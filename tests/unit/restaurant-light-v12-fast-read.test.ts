// @vitest-environment node
import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { restaurantV12Handler } from '../../supabase/functions/_shared/restaurant-light-v12-api.ts'
import { readFastOutingE } from '../../supabase/functions/_shared/restaurant-light-v12-fast-read.ts'
import { compileDailyOutings } from '../../supabase/functions/_shared/restaurant-light-v12-daily-build.ts'
import { projectLightV12D, type MenuPublicationD } from '../../supabase/functions/_shared/restaurant-light-v12-d.ts'
import { buildOutingSearchIndexE, outingDailyCheckout, prepare, prepareIndexedOutingE, providerRequest, readSearch, results, searchIdentity,
  validatedChoices, type Catalogue, type PreparedV12, type RestaurantSource } from '../../supabase/functions/_shared/restaurant-light-v12.ts'

const now = new Date('2026-12-21T08:44:40Z')
const id = (n:number) => '10000000-0000-4000-8000-'+String(n).padStart(12,'0')
const base = {party:2,locale:'vi',mode:'zone',zone:'Nha Trang',moment:'dinner',visitDateTime:'2026-12-21T19:00'}
const rules = {refined:true,specialtyD:true,criteriaE:true}
const request = {pin:null,received:now}
const detail = ({culinaryD,...venue}:RestaurantSource) => venue
const coast = (n:number, name:string, menu:string[], fields:Partial<RestaurantSource>={}):RestaurantSource =>
  ({id:id(n),name,address:'Nha Trang',point:{latitude:12.24,longitude:109.19},placeId:'test-'+n,
    menu:menu.map(name=>({name})),homeScore:4.2,homeReviewCount:50,...fields})
const fixture:Catalogue = projectLightV12D({dishTerms:[],restaurants:[
  coast(1,'Mai Hương Hải Sản',['Tôm sú nướng','Cá hấp'],{categoryLabels:['seafood restaurant'],features:{cozy:true}}),
  coast(2,'Green Home',['Tôm thẻ nướng','Cơm bò'],{features:{cozy:true}}),
  coast(3,'Goen Restaurant',['Tôm nướng','Sushi'],{features:{cozy:true}}),
  coast(4,'Hải sản Cô Mai',['Tôm hùm nướng','Tôm tít hấp'],{categoryLabels:['seafood restaurant'],features:{cozy:false}}),
  coast(5,'Barrique Nha Trang',['Bò bít tết'],{features:{cozy:true}}),
  coast(6,'Green Home duplicate',['Tôm nướng'],{placeId:'test-2',homeScore:4.1,features:{cozy:true}}),
  coast(7,'Restaurant éloigné',['Tôm nướng'],{address:'Cam Ranh',point:{latitude:11.8,longitude:109.1},features:{cozy:true}}),
]},[])

async function compare(catalogue:Catalogue,wish:string,params:Record<string,unknown>={},at=now) {
  const search=readSearch({...base,wish,...params},true,true)
  const index=JSON.parse(JSON.stringify(buildOutingSearchIndexE(catalogue,search.locale)))
  const old=prepare(catalogue,search,at,'helpeat','menu_v14',rules)
  const hydrate=vi.fn(async (ids:string[])=>ids.map(id=>detail(catalogue.restaurants.find(r=>r.id===id)!)))
  const next=await prepareIndexedOutingE(index,search,at,hydrate)
  const oldInput=providerRequest(old,'terra','compact_v1'),nextInput=providerRequest(next,'terra','compact_v1')
  expect(nextInput).toEqual(oldInput)
  expect(next.eligibleCount).toBe(old.eligibleCount)
  expect(next.candidates.map(c=>[c.card.id,c.group,c.preferredDishes,c.criteriaEvidence])).toEqual(
    old.candidates.map(c=>[c.card.id,c.group,c.preferredDishes,c.criteriaEvidence]))
  if (old.candidates.length) {
    expect(hydrate).toHaveBeenCalledExactlyOnceWith(old.candidates.map(c=>c.card.id))
    expect(await searchIdentity(next,'helpeat',nextInput,'compact_v1')).toBe(await searchIdentity(old,'helpeat',oldInput,'compact_v1'))
  } else expect(hydrate).not.toHaveBeenCalled()
  const example={choices:old.candidates.slice(0,1).map(c=>({id:c.id,group:c.group,reason:c.card.name,
    cautions:[],unknown:[],unmet:[],dish_refs:c.preferredDishes.slice(0,1)}))}
  expect(results(next,validatedChoices(example,next),'ai',true)).toEqual(results(old,validatedChoices(example,old),'ai',true))
  return {search,old,next,index}
}

describe('prepared public E search',()=>{
  it('starts new searches on Storage and continues saved sessions on their original reader',async()=>{
    const publication=id(50)
    const catalogue=vi.fn(async()=>fixture)
    const current=vi.fn(async(search:ReturnType<typeof readSearch>)=>({
      prepared:prepare(fixture,search,now,'helpeat','menu_v14',rules),publication,
      availabilityStamp:'guards',verify:vi.fn(async()=>{}),
    }))
    const handler=restaurantV12Handler({
      authorize:async()=>({user:id(100),scope:'helpeat',organization:null}),catalogue,
      publicHelpeat:true,publicSpecialtyD:true,publicCriteriaE:true,continueLegacyOutings:true,
      preparePublicOuting:current,now:()=>now,
    })
    const send=(extra:Record<string,unknown>)=>handler(new Request('https://fixture.test/public',{
      method:'POST',body:JSON.stringify({client:'helpeat',...base,wish:'Tôm nướng',...extra}),
    }))
    const fresh=await send({})
    expect(fresh.status).toBe(200)
    expect(await fresh.json()).toHaveProperty('cataloguePublication',publication)
    expect(current).toHaveBeenCalledTimes(1)
    expect(catalogue).not.toHaveBeenCalled()
    const legacy=await send({seen:[id(1)]})
    expect(legacy.status).toBe(200)
    const older=await legacy.json()
    expect(older).not.toHaveProperty('cataloguePublication')
    expect([...older.main,...older.alternatives].map(r=>r.id)).not.toContain(id(1))
    expect(catalogue).toHaveBeenCalledTimes(1)
    expect(current).toHaveBeenCalledTimes(1)
    const pinned=await send({seen:[id(1)],cataloguePublication:publication})
    expect(pinned.status).toBe(200)
    expect(await pinned.json()).toHaveProperty('cataloguePublication',publication)
    expect(current.mock.calls).toHaveLength(2)
  })

  it.each([
    ['Hai san tuoi',{}],['Tom nuong',{}],['Nha hang am cung',{}],['Nhà hàng ấm cúng, ưu tiên yên tĩnh',{}],
    ['Hải sản nhưng không ăn tôm',{}],['Tôm nướng',{seen:[id(2)],seenPlaceIds:['test-3']}],
    ['',{}],['', {mode:'gps',origin:{latitude:12.242,longitude:109.19}}],
    ['Restaurant chaleureux',{locale:'fr'}],['Salle privée obligatoire',{locale:'fr'}],
  ])('preserves E ranking, model input, response and cache for %j',async (wish,params)=>{
    const {next} = await compare(fixture,wish,params)
    if (wish==='Hai san tuoi') expect(next.candidates.map(x=>x.card.id)).not.toContain(id(2))
    if (wish==='Tom nuong') expect(next.candidates.map(x=>x.card.id)).not.toContain(id(4))
    if (wish==='Tôm nướng') expect(next.candidates.map(x=>x.card.id)).not.toContain(id(6))
  })

  it('hydrates exactly once and rejects an invalidated snapshot before any provider call',async()=>{
    const index=buildOutingSearchIndexE(fixture,'vi')
    const paths:string[]=[]
    const rpc=vi.fn(async (url:URL|RequestInfo)=>{
      const endpoint=String(url).split('/').at(-1)!
      paths.push(endpoint)
      return endpoint.endsWith('_index') ? Response.json({publication:id(50),checkout:outingDailyCheckout,denied:[],masked:{},revision:627,sql_ms:2,index})
        : Response.json(null)
    })
    const provider=vi.fn()
    const handler=restaurantV12Handler({
      authorize:async()=>({user:id(100),scope:'helpeat',organization:null}),catalogue:async()=>fixture,
      publicHelpeat:true,publicSpecialtyD:true,publicCriteriaE:true,providerKey:provider,
      preparePublicOuting:(search,clock,params,record)=>readFastOutingE('https://example.invalid','test',search,clock,params,record,rpc),
      now:()=>now,
    })
    const response=await handler(new Request('https://example.invalid/public',{method:'POST',body:JSON.stringify({client:'helpeat',...base,wish:'Tom nuong'})}))
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({error:'outingRefreshResults'})
    expect(provider).not.toHaveBeenCalled()
    expect(paths).toEqual(['helpeat_outing_daily_index','helpeat_outing_daily_details'])
  })

  it('uses one prepared index and only the shortlisted detail rows',async()=>{
    const search=readSearch({...base,wish:'Hai san tuoi'},true)
    const legacy=prepare(fixture,search,now,'helpeat','menu_v14',rules)
    const ids=legacy.candidates.map(c=>c.card.id)
    const index=buildOutingSearchIndexE(fixture,'vi')
    const rpc=vi.fn(async (url:URL|RequestInfo,request?:RequestInit)=>{
      const endpoint=String(url).split('/').at(-1)
      if (endpoint==='helpeat_outing_daily_index') {
        return Response.json({publication:id(50),checkout:outingDailyCheckout,denied:[],masked:{},revision:627,sql_ms:2,index})
      }
      if (endpoint==='helpeat_outing_daily_check') return Response.json(true)
      expect(endpoint).toBe('helpeat_outing_daily_details')
      expect(JSON.parse(request?.body as string)).toEqual({p_language:'vi',p_publication:id(50),p_ids:ids,p_denied:[],p_masked:{}})
      return Response.json({items:ids.map(id=>detail(fixture.restaurants.find(r=>r.id===id)!)),sql_ms:3})
    })
    const record=vi.fn()
    const ready=await readFastOutingE('https://example.invalid','test',search,()=>now,request,record,rpc)
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(record).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({sql_ms:5,revision:627,source:'projected'}))
    expect(providerRequest(ready.prepared,'terra','compact_v1')).toEqual(providerRequest(legacy,'terra','compact_v1'))
    await ready.verify()
    expect(rpc).toHaveBeenCalledTimes(3)
  })

  it('fails closed without rebuilding, falling back or repeating a 57014',async()=>{
    const paths:string[]=[]
    const rpc=vi.fn(async (url:URL|RequestInfo)=>{
      const endpoint=String(url).split('/').at(-1)!
      paths.push(endpoint)
      return Response.json({code:'57014',message:'canceling statement due to statement timeout'},{status:500})
    })
    await expect(readFastOutingE('https://example.invalid','test',readSearch({...base,wish:'Tom nuong'},true),
      ()=>now,request,undefined,rpc)).rejects.toThrow('UNAVAILABLE')
    expect(paths).toEqual(['helpeat_outing_daily_index'])
  })

  it('puts each publication in the cache key and checks cached results for live withdrawals',async()=>{
    const index=buildOutingSearchIndexE(fixture,'vi')
    const oldPublication=id(50),newPublication=id(51)
    const before=new Date('2026-12-21T16:59:59Z'),after=new Date('2026-12-21T17:00:01Z')
    const makeSearch=(parameters:Record<string,unknown>={})=>new Request('https://example.invalid/public',{
      method:'POST',body:JSON.stringify({client:'helpeat',...base,visitDateTime:'2026-12-22T19:00',wish:'Tom nuong',...parameters}),
    })
    let received=before
    let withdrawn=false
    const rpcs:{endpoint:string; body:Record<string,unknown>}[]=[]
    const rpc=vi.fn(async (url:URL|RequestInfo,request?:RequestInit)=>{
      const endpoint=String(url).split('/').at(-1)!
      const body=JSON.parse(request?.body as string)
      rpcs.push({endpoint,body})
      if (endpoint.endsWith('_index')) {
        const publication=body.p_publication ?? (body.p_started_at===before.toISOString()?oldPublication:newPublication)
        return Response.json({publication,checkout:outingDailyCheckout,denied:[],masked:{},revision:627,sql_ms:2,index})
      }
      if (endpoint.endsWith('_details')) return Response.json({items:body.p_ids.map((idValue:string)=>
        detail(fixture.restaurants.find(r=>r.id===idValue)!)),sql_ms:3})
      return Response.json(!withdrawn)
    })
    const hashes:string[]=[]
    const provider=vi.fn()
    let prepared:PreparedV12
    const handler=restaurantV12Handler({
      authorize:async()=>({user:id(100),scope:'helpeat',organization:null}),catalogue:async()=>fixture,
      publicHelpeat:true,publicSpecialtyD:true,publicCriteriaE:true,providerKey:()=> 'test',
      preparePublicOuting:async (search,clock,params,record)=>{
        const frozen=await readFastOutingE('https://example.invalid','test',search,clock,params,record,rpc)
        prepared=frozen.prepared
        return frozen
      },
      http:provider,
      reserve:async (_user,hash)=>{
        hashes.push(hash)
        const item=prepared.candidates[0]
        return {state:'ok',result:{choices:[{id:item.id,group:item.group,reason:'Tôm nướng',
          cautions:[],unknown:[],unmet:[],dish_refs:[1]}]}}
      },finish:async()=>{},now:()=>received,
    })
    const first=await (await handler(makeSearch())).json()
    expect(first.cataloguePublication).toBe(oldPublication)
    expect(first.source).toBe('cache')
    expect((await (await handler(makeSearch())).json()).cataloguePublication).toBe(oldPublication)
    received=after
    expect((await (await handler(makeSearch())).json()).cataloguePublication).toBe(newPublication)
    expect(hashes[0]).toBe(hashes[1])
    expect(hashes[1]).not.toBe(hashes[2])
    const continuation=await handler(makeSearch({seen:[id(1)],seenPlaceIds:['test-1'],cataloguePublication:oldPublication}))
    expect((await continuation.json()).cataloguePublication).toBe(oldPublication)
    expect(rpcs.at(-2)?.body).toMatchObject({p_publication:oldPublication})
    expect(rpcs.filter(x=>x.endpoint.endsWith('_details')).at(-1)?.body.p_ids).not.toContain(id(1))
    const beforeInvalidContinuation=rpc.mock.calls.length
    expect((await handler(makeSearch({seen:[id(1)]}))).status).toBe(409)
    expect(rpc).toHaveBeenCalledTimes(beforeInvalidContinuation)
    withdrawn=true
    const blocked=await handler(makeSearch())
    expect(blocked.status).toBe(409)
    expect(await blocked.json()).toEqual({error:'outingRefreshResults'})
    expect(provider).not.toHaveBeenCalled()
  })

  it('removes a documented invalidated dish and retains the other dishes of that venue',async()=>{
    const search=readSearch({...base,wish:'Tom nuong'},true,true)
    const index=buildOutingSearchIndexE(fixture,'vi')
    const rpc=vi.fn(async (url:URL|RequestInfo,init?:RequestInit)=>{
      const endpoint=String(url).split('/').at(-1)!
      if (endpoint.endsWith('_index')) return Response.json({publication:id(50),checkout:outingDailyCheckout,
        denied:[],masked:{[id(1)]:['cá hấp']},revision:627,sql_ms:2,index})
      const {p_ids}=JSON.parse(init?.body as string)
      return Response.json({items:p_ids.map((venueId:string)=>detail(fixture.restaurants.find(x=>x.id===venueId)!)),sql_ms:2})
    })
    const {prepared}=await readFastOutingE('https://example.invalid','test',search,()=>now,request,undefined,rpc)
    const venue=prepared.candidates.find(item=>item.card.id===id(1))
    expect(venue?.input.menu).toEqual(['Tôm sú nướng'])
    expect(venue?.preferredDishes).toEqual([1])
  })

  const source=process.env.HELPEAT_OUTING_AUDIT_SNAPSHOT
  it.skipIf(!source)('replays the frozen production-derived VI/FR catalogue without model calls',async()=>{
    const stored=JSON.parse(readFileSync(source!,'utf8').replace(/^\uFEFF/u,'')).rows[0] as {catalogue:Catalogue;evidence:MenuPublicationD[]}
    const catalogue=projectLightV12D(stored.catalogue,stored.evidence)
    const snapshot = {catalogue:stored.catalogue,culinary:null,evidence:stored.evidence,
      revision:627,basis:'a'.repeat(32),capturedAt:'2026-12-11T06:36:42Z',
      bindings:Object.fromEntries(stored.catalogue.restaurants.map(venue=>[venue.id,{organization:id(100),
        scope:'establishment:'+venue.id,placeId:venue.placeId??null,dishes:[],reportsFr:venue.reportSheets??[]}]))}
    const compilationStarted=performance.now(), beforeCPU=process.cpuUsage()
    const publication=compileDailyOutings(snapshot)
    const compilationCpu=process.cpuUsage(beforeCPU), compileMs=performance.now()-compilationStarted
    for (const locale of ['vi','fr'] as const) {
      expect(JSON.stringify(publication[locale])===JSON.stringify(buildOutingSearchIndexE(catalogue,locale))).toBe(true)
    }
    const cases=[['Hai san tuoi','vi'],['Tom nuong','vi'],['Nha hang am cung','vi'],['Hải sản tươi, không gian ấm cúng','vi'],
      ['Hải sản nhưng không ăn tôm','vi'],['Không muốn nhạc sống','vi'],['Không cần máy lạnh','vi'],['Pizza','vi'],['','vi'],
      ['Restaurant chaleureux','fr'],['Restaurant calme, terrasse si possible','fr'],['Salle privée obligatoire','fr']] as const
    const report=[]
    const bytes=(value:unknown)=>Buffer.byteLength(JSON.stringify(value),'utf8')
    const directBytes=bytes({catalogue:stored.catalogue,culinary:Object.fromEntries(catalogue.restaurants.map(x=>[x.id,x.culinaryD]))})
    const measureDate = new Date('2026-12-11T06:36:42Z')
    for (const [wish,locale] of cases) {
      const {next,search,index}=await compare(catalogue,wish,{locale,visitDateTime:'2026-12-11T19:00'},measureDate)
      const selected=next.candidates.map(c=>c.card.id)
      const payload=selected.map(id=>detail(catalogue.restaurants.find(x=>x.id===id)!))
      const timings=[[],[]] as number[][]
      for (let iteration=0;iteration<3;iteration++) {
        const before=performance.now()
        prepare(catalogue,search,measureDate,'helpeat','menu_v14',rules)
        timings[0].push(performance.now()-before)
        const after=performance.now()
        await prepareIndexedOutingE(index,search,measureDate,async()=>payload)
        timings[1].push(performance.now()-after)
      }
      const indexBytes=bytes(index),detailsBytes=bytes(payload)
      report.push({wish,locale,restaurants:next.candidates.map(c=>({id:c.card.id,name:c.card.name,group:c.group})),
        candidate_count:selected.length,old_bytes:directBytes,index_bytes:indexBytes,details_bytes:detailsBytes,
        reduction_pct:Number((100*(1-(indexBytes+detailsBytes)/directBytes)).toFixed(2)),
        preselection_ms:timings.map(xs=>Number(xs.sort((a,b)=>a-b)[1].toFixed(3))),
        same_provider_request:true,same_visible_response:true,same_cache_identity:true})
    }
    if (process.env.HELPEAT_OUTING_AUDIT_RESULTS) writeFileSync(process.env.HELPEAT_OUTING_AUDIT_RESULTS,
      JSON.stringify({restaurants:catalogue.restaurants.length,provider_calls:0,
        build:{wall_ms:compileMs,cpu_user_ms:compilationCpu.user/1000,cpu_system_ms:compilationCpu.system/1000},
        cases:report},null,2)+'\n')
    if (process.env.HELPEAT_OUTING_AUDIT_NATIVE_INPUT) writeFileSync(process.env.HELPEAT_OUTING_AUDIT_NATIVE_INPUT,
      JSON.stringify({raw:stored.catalogue,evidence:stored.evidence,compiled:catalogue,
        indices:{vi:buildOutingSearchIndexE(catalogue,'vi'),fr:buildOutingSearchIndexE(catalogue,'fr')},
        cases:report.map(x=>({wish:x.wish,locale:x.locale,ids:x.restaurants.map(r=>r.id)}))}))
  },240000)
})
