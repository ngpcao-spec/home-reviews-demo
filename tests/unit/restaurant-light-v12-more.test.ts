// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { restaurantV12Handler } from '../../supabase/functions/_shared/restaurant-light-v12-api.ts'
import { projectLightV12D } from '../../supabase/functions/_shared/restaurant-light-v12-d.ts'
import type { RestaurantSource } from '../../supabase/functions/_shared/restaurant-light-v12.ts'

const listingId = (id: number) => 'acbd1234-0000-4000-8000-' + String(id).padStart(12, '0')
const origin = { latitude: 12.24, longitude: 109.19 }
const visit = '2026-12-11T19:00'
const search = { client:'helpeat', party:6, locale:'vi', mode:'gps', origin, moment:'dinner',
  wish:'Hải sản tươi, không gian yên tĩnh', visitDateTime:visit }

function seafood(id: number, overrides: Partial<RestaurantSource> = {}): RestaurantSource {
  return { id:listingId(id), placeId:'ChIJ-Seafood-'+id, name:'Hải Sản '+id, point:origin, zones:['Nha Trang'],
    categoryLabels:['Nhà hàng hải sản'], features:{quiet:true}, homeScore:5 - id / 100, homeReviewCount:10,
    menuCleanupPilot:{vi:['Tôm sú nướng'],fr:['Crevettes grillées']}, ...overrides }
}

type Payload = {
  source: string; more: boolean; moment: string
  main: { id: string; placeId: string }[]; alternatives: Payload['main']
}
type ProviderInput = {
  party: number; wish: string; meal: { local: string }; area: { mode: string }
  allocation: { main: number; alternative: number }; candidates: { i: string; g: 'm' | 'a' }[]
}

function setup(initial: RestaurantSource[]) {
  let catalogue = initial
  let now = new Date('2026-12-11T11:59:00Z')
  const saved = new Map<string, unknown>()
  const audits: Record<string, unknown>[] = []
  const reserve = vi.fn(async (_user:string, key:string) => saved.has(key)
    ? {state:'ok', result:saved.get(key)} : {state:'reserved', id:key})
  const http = vi.fn(async (_url:string | URL | Request, options?:RequestInit) => {
    const request = JSON.parse(String(options?.body))
    expect(request.model).toBe('gpt-6.1-terra')
    expect(request.reasoning.effort).toBe('medium')
    const input: ProviderInput = JSON.parse(request.input)
    expect(input.candidates.length).toBeLessThanOrEqual(20)
    const main = input.candidates.filter(candidate => candidate.g === 'm')
    const alternatives = input.candidates.filter(candidate => candidate.g === 'a')
    const picks = main.length === 20 ? main.slice(1, 8) : main.slice(0, input.allocation.main)
    const choices = [...picks, ...alternatives.slice(0, input.allocation.alternative)].map(candidate => ({
      id:candidate.i, group:candidate.g === 'm' ? 'main' : 'alternative', reason:'Phù hợp cho nhóm.',
      cautions:[], unknown:[], unmet:[], dish_refs:[],
    }))
    return Response.json({status:'completed', model:request.model,
      output:[{content:[{type:'output_text', text:JSON.stringify({choices})}]}]})
  })
  const readCatalogue = vi.fn(async () => projectLightV12D({restaurants:catalogue,dishTerms:[]}, []))
  const handler = restaurantV12Handler({
    publicHelpeat:true, publicSpecialtyD:true, publicCriteriaE:true, now:()=>now,
    authorize:async()=>({user:'fixture', scope:'helpeat', organization:null}), catalogue:readCatalogue,
    providerKey:()=>'fixture', reserve, finish:async (id, result)=>{saved.set(id, result)}, http,
    recordSearch:async (_user, event)=>{audits.push(event)}, recordTiming:()=>{},
  })
  const call = (criteria:Record<string,unknown> = {}) => handler(new Request('https://fixture.test', {
    method:'POST', body:JSON.stringify({...search,...criteria}),
  }))
  const page = async (criteria?:Record<string,unknown>):Promise<Payload> => {
    const response = await call(criteria)
    expect(response.status).toBe(200)
    return response.json()
  }
  return {
    call, page, reserve, http, readCatalogue, audits,
    update: (next:RestaurantSource[], time:string) => {catalogue = next; now = new Date(time)},
  }
}

const presented = (pages: Payload[]) => {
  const cards = pages.flatMap(page => [...page.main, ...page.alternatives])
  return { seen:cards.map(card => card.id), seenPlaceIds:cards.map(card => card.placeId) }
}

describe('additional restaurants on the public E Medium route', () => {
  it('loads the public zone suggestions only after authorization and without loading the search catalogue', async () => {
    const authorize = vi.fn(async () => ({user:'fixture', scope:'helpeat', organization:null}))
    const listZones = vi.fn(async () => ['Nha Trang', 'Cam Lâm'])
    const catalogue = vi.fn(async () => { throw Error('fixture catalogue unavailable') })
    const http = vi.fn(async () => { throw Error('provider must not be called') })
    const handler = restaurantV12Handler({publicHelpeat:true, publicSpecialtyD:true, publicCriteriaE:true,
      catalogue, authorize, listZones, http})
    const request = () => new Request('https://fixture.test', {
      method:'POST', body:JSON.stringify({client:'helpeat', action:'zones', locale:'vi'}),
    })

    authorize.mockRejectedValueOnce(Error('UNAUTHORIZED'))
    expect((await handler(request())).status).toBe(401)
    expect(listZones).not.toHaveBeenCalled()
    const response = await handler(request())
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({zones:['Cam Lâm','Nha Trang']})
    expect(listZones).toHaveBeenCalledOnce()
    expect(catalogue).not.toHaveBeenCalled()
    expect(http).not.toHaveBeenCalled()
  })

  it('retains the prior zone source when the common catalogue is disabled', async () => {
    const catalogue = vi.fn(async () => ({restaurants:[seafood(1)],dishTerms:[]}))
    const handler = restaurantV12Handler({publicHelpeat:true, publicSpecialtyD:true, publicCriteriaE:true,
      catalogue, listZones:async()=>null,
      authorize:async()=>({user:'fixture', scope:'helpeat', organization:null})})
    const response = await handler(new Request('https://fixture.test', {
      method:'POST', body:JSON.stringify({client:'helpeat', action:'zones', locale:'fr'}),
    }))
    expect(await response.json()).toMatchObject({zones:['Nha Trang']})
    expect(catalogue).toHaveBeenCalledWith(null,'fr')
  })

  it('excludes displayed listings and their aliases while keeping unseen candidates and the original visit', async () => {
    const restaurants = Array.from({length:20}, (_, i) => seafood(i + 1))
    const rejected = [
      seafood(25, {point:{latitude:13, longitude:109.19}}),
      seafood(26, {features:{}}),
      seafood(27, {name:'Quán tổng hợp', categoryLabels:[]}),
      seafood(28, {hours:{
        source:'google_maps_place_details', observed_at:'2026-12-01T08:00:00Z', collection_language:'vi', source_fields:[],
        timezone:'Asia/Ho_Chi_Minh', timezone_source:'provider', permanently_closed:false, temporarily_closed:false,
        additional:[], open_at_observation:null, live:false, holiday_exceptions_known:false,
        weekly:[
          {day:4, label:'', raw:'', status:'closed', intervals:[]},
          {day:5, label:'', raw:'', status:'parsed', intervals:[{start:1160,end:1320}]},
        ],
      }}),
    ]
    const run = setup([...restaurants,...rejected])
    const first = await run.page()
    expect(first.source).toBe('ai')
    expect(first.main).toHaveLength(7)
    expect(first.more).toBe(true)
    expect(run.audits[0].candidate_ids).toEqual(restaurants.map(restaurant => restaurant.id))
    const retired = first.main[0]
    const alias = seafood(29, {placeId:retired.placeId, homeScore:5})
    run.update([...restaurants.filter(r => r.id !== retired.id), alias, ...rejected], '2026-12-11T12:45:00Z')

    const second = await run.page(presented([first]))
    expect(second.main).toHaveLength(10)
    expect(second.more).toBe(true)
    expect(run.audits[1].candidate_ids).toContain(restaurants[0].id)
    expect(run.audits[1].candidate_ids).not.toContain(alias.id)

    const third = await run.page(presented([first, second]))
    expect(third.main).toHaveLength(3)
    expect(third.more).toBe(false)
    const seen = presented([first, second, third])
    expect(new Set(seen.seen).size).toBe(20)
    expect(new Set(seen.seenPlaceIds).size).toBe(20)
    expect(seen.seen).not.toContain(alias.id)
    expect(seen.seen).not.toContain(rejected[3].id)
    expect(run.http).toHaveBeenCalledTimes(3)
    expect(run.reserve).toHaveBeenCalledTimes(3)
    for (const [, options] of run.http.mock.calls) {
      const input: ProviderInput = JSON.parse(JSON.parse(String(options?.body)).input)
      expect(input).toMatchObject({party:6, wish:search.wish, meal:{local:visit}, area:{mode:'around_me'}})
    }

    const exhausted = await run.page(seen)
    expect(exhausted).toMatchObject({source:'presel', more:false, main:[], alternatives:[], moment:visit})
    expect(run.audits.at(-1)).toMatchObject({candidate_count:0, sent_to_ai:false})
    expect(run.reserve).toHaveBeenCalledTimes(3)
    expect(run.http).toHaveBeenCalledTimes(3)
  })

  it('preserves the first-page cache and includes both exclusion lists in the continuation identity', async () => {
    const run = setup([seafood(1), seafood(2)])
    const criteria = {mode:'zone', zone:'Nha Trang'}
    const first = await run.page(criteria)
    expect(first.source).toBe('ai')
    expect(await run.page({...criteria,seen:[],seenPlaceIds:[]})).toEqual({...first,source:'cache'})

    const ids = [listingId(25), listingId(26)]
    const otherPlaces = ['ChIJ-other-1', 'ChIJ-other-2']
    expect((await run.page({...criteria, seen:ids, seenPlaceIds:otherPlaces})).source).toBe('ai')
    expect((await run.page({...criteria, seen:[ids[1].toUpperCase(), ...ids],
      seenPlaceIds:[otherPlaces[1], ...otherPlaces]})).source).toBe('cache')
    expect((await run.page({...criteria, seen:ids, seenPlaceIds:otherPlaces.slice(0,1)})).source).toBe('ai')
    expect((await run.page({...criteria, seen:ids.slice(0,1), seenPlaceIds:otherPlaces})).source).toBe('ai')
    expect(new Set(run.reserve.mock.calls.map(([,key])=>key)).size).toBe(4)
    expect(run.http).toHaveBeenCalledTimes(4)
  })

  it('validates the public place IDs before reading the catalogue', async () => {
    const run = setup([seafood(1)])
    for (const seenPlaceIds of ['ChIJ-example', [4], [''], ['ChIJ invalid'], Array(301).fill('ChIJ-example')]) {
      expect((await run.call({seenPlaceIds})).status).toBe(400)
    }
    expect(run.readCatalogue).not.toHaveBeenCalled()
    expect(run.http).not.toHaveBeenCalled()
  })
})
