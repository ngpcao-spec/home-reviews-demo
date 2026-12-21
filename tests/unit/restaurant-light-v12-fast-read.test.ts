// @vitest-environment node
import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { restaurantV12Handler } from '../../supabase/functions/_shared/restaurant-light-v12-api.ts'
import { readFastOutingE } from '../../supabase/functions/_shared/restaurant-light-v12-fast-read.ts'
import { projectLightV12D, type MenuPublicationD } from '../../supabase/functions/_shared/restaurant-light-v12-d.ts'
import { buildOutingSearchIndexE, prepare, prepareIndexedOutingE, providerRequest, readSearch, results, searchIdentity,
  validatedChoices, type Catalogue, type RestaurantSource } from '../../supabase/functions/_shared/restaurant-light-v12.ts'

const now = new Date('2026-12-21T08:44:40Z')
const id = (n:number) => '10000000-0000-4000-8000-'+String(n).padStart(12,'0')
const base = {party:2,locale:'vi',mode:'zone',zone:'Nha Trang',moment:'dinner',visitDateTime:'2026-12-21T19:00'}
const rules = {refined:true,specialtyD:true,criteriaE:true}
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
      return endpoint.endsWith('_index') ? Response.json({publication:id(50),source:'projected',revision:627,sql_ms:2,index})
        : Response.json({items:null,sql_ms:2})
    })
    const provider=vi.fn()
    const handler=restaurantV12Handler({
      authorize:async()=>({user:id(100),scope:'helpeat',organization:null}),catalogue:async()=>fixture,
      publicHelpeat:true,publicSpecialtyD:true,publicCriteriaE:true,providerKey:provider,
      preparePublicOuting:(search,clock,record)=>readFastOutingE('https://example.invalid','test',search,clock,record,rpc),
      now:()=>now,
    })
    const response=await handler(new Request('https://example.invalid/public',{method:'POST',body:JSON.stringify({client:'helpeat',...base,wish:'Tom nuong'})}))
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({error:'outingUnavailable'})
    expect(provider).not.toHaveBeenCalled()
    expect(paths).toEqual(['helpeat_outing_fast_index','helpeat_outing_fast_details'])
  })

  it('uses one prepared index and only the shortlisted detail rows',async()=>{
    const search=readSearch({...base,wish:'Hai san tuoi'},true)
    const legacy=prepare(fixture,search,now,'helpeat','menu_v14',rules)
    const ids=legacy.candidates.map(c=>c.card.id)
    const index=buildOutingSearchIndexE(fixture,'vi')
    const rpc=vi.fn(async (url:URL|RequestInfo,request?:RequestInit)=>{
      const endpoint=String(url).split('/').at(-1)
      if (endpoint==='helpeat_outing_fast_index') return Response.json({publication:id(50),source:'projected',revision:627,sql_ms:2,index})
      expect(endpoint).toBe('helpeat_outing_fast_details')
      expect(JSON.parse(request?.body as string)).toEqual({p_language:'vi',p_publication:id(50),p_ids:ids})
      return Response.json({items:ids.map(id=>detail(fixture.restaurants.find(r=>r.id===id)!)),sql_ms:3})
    })
    const record=vi.fn()
    const ready=await readFastOutingE('https://example.invalid','test',search,()=>now,record,rpc)
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(record).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({sql_ms:5,revision:627,source:'projected'}))
    expect(providerRequest(ready,'terra','compact_v1')).toEqual(providerRequest(legacy,'terra','compact_v1'))
  })

  it('claims one rebuild and does not repeat a 57014',async()=>{
    const paths:string[]=[]
    const rpc=vi.fn(async (url:URL|RequestInfo)=>{
      const endpoint=String(url).split('/').at(-1)!
      paths.push(endpoint)
      if (endpoint.endsWith('_index')) return Response.json({publication:null,index:null,sql_ms:1})
      if (endpoint.endsWith('_claim')) return Response.json(id(50))
      return Response.json({code:'57014',message:'canceling statement due to statement timeout'},{status:500})
    })
    await expect(readFastOutingE('https://example.invalid','test',readSearch({...base,wish:'Tom nuong'},true),()=>now,undefined,rpc)).rejects.toThrow('UNAVAILABLE')
    expect(paths).toEqual(['helpeat_outing_fast_index','helpeat_outing_fast_claim','helpeat_outing_d_catalog'])
  })

  const source=process.env.HELPEAT_OUTING_AUDIT_SNAPSHOT
  it.skipIf(!source)('replays the frozen production-derived VI/FR catalogue without model calls',async()=>{
    const stored=JSON.parse(readFileSync(source!,'utf8').replace(/^\uFEFF/u,'')).rows[0] as {catalogue:Catalogue;evidence:MenuPublicationD[]}
    const catalogue=projectLightV12D(stored.catalogue,stored.evidence)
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
      for (let iteration=0;iteration<5;iteration++) {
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
        preselection_ms:timings.map(xs=>Number(xs.sort((a,b)=>a-b)[2].toFixed(3))),
        same_provider_request:true,same_visible_response:true,same_cache_identity:true})
    }
    if (process.env.HELPEAT_OUTING_AUDIT_RESULTS) writeFileSync(process.env.HELPEAT_OUTING_AUDIT_RESULTS,
      JSON.stringify({restaurants:catalogue.restaurants.length,provider_calls:0,cases:report},null,2)+'\n')
    if (process.env.HELPEAT_OUTING_AUDIT_NATIVE_INPUT) writeFileSync(process.env.HELPEAT_OUTING_AUDIT_NATIVE_INPUT,
      JSON.stringify({raw:stored.catalogue,evidence:stored.evidence,compiled:catalogue,
        indices:{vi:buildOutingSearchIndexE(catalogue,'vi'),fr:buildOutingSearchIndexE(catalogue,'fr')},
        cases:report.map(x=>({wish:x.wish,locale:x.locale,ids:x.restaurants.map(r=>r.id)}))}))
  },180000)
})
