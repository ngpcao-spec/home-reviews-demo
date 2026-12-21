import { buildOutingSearchIndexE, outingDailyCheckout, outingMenuRevocationKey,
  type Catalogue, type RestaurantSource } from './restaurant-light-v12.ts'
import { lightV12DCache, projectLightV12D, type CulinaryProjectionD, type MenuPublicationD } from './restaurant-light-v12-d.ts'

export function documentedDishLabels(venue:RestaurantSource) {
  const menu = venue.culinaryD?.menu
  if (!menu) return {}
  const frIds = new Set(menu.fr.map(dish=>dish.dishId).filter(Boolean))
  const viIds = new Set(menu.vi.map(dish=>dish.dishId).filter(Boolean))
  const byDish = new Map<string,Set<string>>()
  for (const dish of [...menu.vi,...menu.fr]) {
    if (!dish.dishId || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(dish.dishId)
        || !frIds.has(dish.dishId) || !viIds.has(dish.dishId)) continue
    const labels = byDish.get(dish.dishId) ?? new Set<string>()
    for (const text of [dish.label,...(dish.originals ?? []).map(original=>original.name)]) {
      const key = text && outingMenuRevocationKey(text)
      if (key) labels.add(key)
    }
    if (labels.size) byDish.set(dish.dishId,labels)
  }
  return Object.fromEntries([...byDish].map(([dishId,labels])=>[dishId,[...labels].sort()]))
}

export type DailyOutingCapture = {
  catalogue:Catalogue
  revision:number
  basis:string
  capturedAt:string
  culinary:Record<string,CulinaryProjectionD>|null
  evidence:MenuPublicationD[]|null
  bindings:Record<string,{
    organization:string
    placeId:string|null
    scope:string
    dishes:string[]
    reportsFr:RestaurantSource['reportSheets']
  }>
}

export function compileDailyOutings(capture:DailyOutingCapture) {
  const {catalogue,culinary,evidence,bindings}=capture
  if (!Array.isArray(catalogue?.restaurants) || !catalogue.restaurants.length || !Array.isArray(catalogue.dishTerms)
      || !Number.isSafeInteger(capture.revision) || !/^[a-f0-9]{32}$/.test(capture.basis)
      || !Number.isFinite(Date.parse(capture.capturedAt))) throw Error('invalid_capture')
  for (const venue of catalogue.restaurants) {
    const binding = bindings[venue.id]
    if (!binding?.scope || !Array.isArray(binding.dishes) || !Array.isArray(binding.reportsFr)
        || (venue.placeId ?? null)!==binding.placeId) throw Error('invalid_venue_binding')
  }
  let vi:Catalogue
  if (culinary) {
    if (Object.keys(culinary).length!==catalogue.restaurants.length) throw Error('invalid_culinary_publication')
    vi = {...catalogue,restaurants:catalogue.restaurants.map(venue=>{
      const proof = culinary[venue.id]
      if (!proof?.specialties || !Array.isArray(proof.menu?.vi) || !Array.isArray(proof.menu.fr)) {
        throw Error('invalid_culinary_publication')
      }
      return {...venue,culinaryD:proof}
    })}
  } else {
    if (!Array.isArray(evidence)) throw Error('missing_culinary_evidence')
    vi = projectLightV12D(catalogue,evidence)
  }
  const fr:Catalogue = {...vi,restaurants:vi.restaurants.map(venue=>({...venue,reportSheets:bindings[venue.id].reportsFr}))}
  return {checkout:outingDailyCheckout,vi:buildOutingSearchIndexE(vi,'vi'),fr:buildOutingSearchIndexE(fr,'fr'),
    details:vi.restaurants.map(({culinaryD,...venue})=>venue),
    labels:Object.fromEntries(vi.restaurants.map(venue=>[venue.id,documentedDishLabels(venue)]))}
}

type Lease = {id:string; lease:string}
type Part = Lease & {part:number; capture:DailyOutingCapture}
type Rpc = <T>(name:string,body:Record<string,unknown>)=>Promise<T>

export async function captureDailyOutings(rpc:Rpc) {
  const started = performance.now()
  const lease = await rpc<Lease|null>('helpeat_outing_daily_claim',{})
  if (!lease) return {status:'idle'} as const
  const capture = await rpc<DailyOutingCapture|null>('helpeat_outing_d_catalog',{
    p_daily_build:lease.id,p_daily_lease:lease.lease,p_algorithm:lightV12DCache,
  })
  if (!capture) return {status:'source_not_ready',id:lease.id} as const
  if (!await rpc<boolean>('helpeat_outing_daily_store',{p_id:lease.id,p_lease:lease.lease,p_capture:capture})) {
    throw Error('capture_not_stored')
  }
  return {status:'captured',id:lease.id,capturedAt:capture.capturedAt,totalMs:performance.now()-started} as const
}

export async function compileDailyOutingPart(rpc:Rpc) {
  const started = performance.now()
  const work = await rpc<Part|null>('helpeat_outing_daily_claim_part',{})
  if (!work) return {status:'idle'} as const
  const compiledAt = performance.now()
  const publication = compileDailyOutings(work.capture)
  const compileMs = performance.now()-compiledAt
  if (!await rpc<boolean>('helpeat_outing_daily_finish_part',{p_id:work.id,p_part:work.part,p_lease:work.lease,
    p_checkout:publication.checkout,p_vi:publication.vi,p_fr:publication.fr,p_labels:publication.labels})) {
    throw Error('publication_part_not_staged')
  }
  return {status:'part_ready',id:work.id,part:work.part,venues:publication.details.length,
    compileMs,totalMs:performance.now()-started} as const
}
