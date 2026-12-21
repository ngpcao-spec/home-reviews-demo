import { outingDailyCheckout, outingMenuRevocationKey, prepareIndexedOutingE, type OutingSearchIndexE, type PreparedV12,
  type readSearch, type RestaurantSource } from './restaurant-light-v12.ts'
import type { CatalogueRead } from './restaurant-light-v12-catalogue.ts'

type Search = ReturnType<typeof readSearch>
type Timed = {sql_ms:number}
type Index = Timed & {publication:string; revision:number; checkout:string; index:OutingSearchIndexE
  denied:string[]; masked:Record<string,string[]>}
type Detail = Timed & {items:RestaurantSource[]}
export type OutingPublicationRequest = {pin:string|null; received:Date}
export type PreparedOutingPublication = {
  prepared:PreparedV12
  publication:string
  availabilityStamp:string
  verify:()=>Promise<void>
}

export function withoutRevokedDishes(venue:RestaurantSource,allowed:(label:string)=>boolean):RestaurantSource {
  const {menu,menuCleanupPilot,culinaryD,dishSpecialty,specialties} = venue
  return {...venue,
    menu:menu?.filter(dish=>allowed(dish.name)).map(dish=>({...dish,aliases:dish.aliases?.filter(allowed)})),
    menuCleanupPilot:menuCleanupPilot && {vi:menuCleanupPilot.vi?.filter(allowed),fr:menuCleanupPilot.fr?.filter(allowed)},
    culinaryD:culinaryD && {...culinaryD,menu:{
      vi:culinaryD.menu.vi.filter(dish=>allowed(dish.label)),fr:culinaryD.menu.fr.filter(dish=>allowed(dish.label)),
    }},
    dishSpecialty:dishSpecialty && allowed(dishSpecialty)?dishSpecialty:undefined,
    specialties:specialties?.filter(allowed),
  }
}

export async function readFastOutingE(url:string,key:string,search:Search,visitClock:()=>Date,
  request:OutingPublicationRequest,record?:(read:CatalogueRead)=>void,http=fetch):Promise<PreparedOutingPublication> {
  const timing = {sql_ms:0,transfer_ms:0,rpc_ms:0,bytes:0}
  const headers = {apikey:key,authorization:'Bearer '+key,'content-type':'application/json'}
  async function rpc<T>(name:string,body:Record<string,unknown>,measure=true) {
    const sent = performance.now()
    const response = await http(new URL('/rest/v1/rpc/'+name,url),{
      method:'POST',redirect:'error',headers,body:JSON.stringify(body),
    })
    if (!response.ok) throw Error('UNAVAILABLE')
    const transferStarted = performance.now()
    const bytes = await response.arrayBuffer()
    const received = performance.now()
    const data = JSON.parse(new TextDecoder().decode(bytes)) as T
    if (measure) {
      timing.transfer_ms += received-transferStarted
      timing.rpc_ms += received-sent
      timing.bytes += bytes.byteLength
    }
    return data
  }
  function sqlTime(row:Timed|null) {
    if (!row || !Number.isFinite(row.sql_ms) || row.sql_ms<0) throw Error('UNAVAILABLE')
    timing.sql_ms += row.sql_ms
  }

  const index = await rpc<Index|null>('helpeat_outing_daily_index',{
    p_language:search.locale,p_publication:request.pin,p_started_at:request.received.toISOString(),
  })
  if (!index) throw Error(request.pin?'outingRefreshResults':'UNAVAILABLE')
  sqlTime(index)
  if (index.checkout!==outingDailyCheckout || typeof index.publication!=='string' || request.pin && index.publication!==request.pin
      || !Array.isArray(index.denied) || !index.masked || typeof index.masked!=='object'
      || !Array.isArray(index.index?.catalogue?.restaurants)
      || !Array.isArray(index.index.catalogue.dishTerms) || !index.index.ranking) throw Error('UNAVAILABLE')
  const guards = {p_publication:index.publication,p_denied:index.denied,p_masked:index.masked}
  const denied = new Set(index.denied)
  const mask = (venue:RestaurantSource)=>{
    const labels = index.masked[venue.id]
    if (!labels) return venue
    const allowed = (label:string)=>!labels.includes(outingMenuRevocationKey(label))
    return withoutRevokedDishes(venue,allowed)
  }
  index.index.catalogue.restaurants = index.index.catalogue.restaurants.filter(venue=>!denied.has(venue.id)).map(venue=>{
    if (!index.masked[venue.id]) return venue
    const rank=index.index.ranking[venue.id]
    rank.facts.specialties = rank.facts.specialties.filter(label=>!index.masked[venue.id].includes(outingMenuRevocationKey(label)))
    return mask(venue)
  })
  const indexBytes = timing.bytes
  const planningStarted = performance.now()
  let hydrationMs = 0
  const prepared = await prepareIndexedOutingE(index.index,search,visitClock(),async ids=>{
    const hydrationStarted = performance.now()
    const detail = await rpc<Detail|null>('helpeat_outing_daily_details',{...guards,p_language:search.locale,p_ids:ids})
    if (!detail) throw Error('outingRefreshResults')
    sqlTime(detail)
    if (!Array.isArray(detail.items)) throw Error('UNAVAILABLE')
    hydrationMs = performance.now()-hydrationStarted
    return detail.items.map(mask)
  })
  const selectionMs = Math.max(0,performance.now()-planningStarted-hydrationMs)
  let availabilityMs = 0
  const report = () => record?.({...timing,source:'projected',revision:index.revision,publication:index.publication,
    fast_publication_hit:true,fast_index_bytes:indexBytes,fast_details_bytes:timing.bytes-indexBytes,
    selection_ms:selectionMs,fast_hydration_ms:hydrationMs,fast_availability_ms:availabilityMs})
  report()
  return {prepared,publication:index.publication,availabilityStamp:JSON.stringify([index.denied,index.masked]),async verify() {
    const started = performance.now()
    const unchanged = await rpc<boolean>('helpeat_outing_daily_check',guards,false)
    availabilityMs = performance.now()-started
    report()
    if (unchanged!==true) throw Error('outingRefreshResults')
  }}
}
