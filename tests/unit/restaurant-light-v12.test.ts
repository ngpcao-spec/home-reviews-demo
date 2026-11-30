import { describe, expect, it } from 'vitest'
import { prepare, providerRequest, readSearch, results, searchIdentity, validatedChoices, type Catalogue, type RestaurantSource } from '../../supabase/functions/_shared/restaurant-light-v12.ts'
import { restaurantV12Handler } from '../../supabase/functions/_shared/restaurant-light-v12-api.ts'
import { recommendationSheet } from '../fixtures/restaurant-recommendation-catalogue'

const now = new Date('2026-11-30T03:30:00Z')
const id = (index:number)=>'aaaaaaaa-0000-4000-8000-'+String(index).padStart(12,'0')
const point = {latitude:12.24,longitude:109.19}
const dishTerms = [{name:'Bún bò',aliases:['Bún bò Huế']},{name:'Hải sản'}]
const venue = (index:number,data:Partial<RestaurantSource>={}):RestaurantSource=>({
  id:id(index),name:'Restaurant '+index,zones:['Nha Trang'],point,address:'Nha Trang, Khánh Hòa, Việt Nam',...data,
})
const search = (fields:Record<string,unknown>={})=>readSearch({party:4,locale:'vi',wish:'',mode:'zone',zone:'Nha Trang',moment:'lunch',...fields})
const catalogue = (restaurants:RestaurantSource[]):Catalogue=>({dishTerms,restaurants})
const fullHours = (start:number,end:number)=>({
  timezone:'Asia/Ho_Chi_Minh',weekly:Array.from({length:7},(_,day)=>({day,status:'parsed',intervals:[{start,end}]})),
}) as RestaurantSource['hours']

describe('Light V12 presélection',()=>{
  it('ranks a documented alias or dish variant ahead of a closer higher score',()=>{
    const p=prepare(catalogue([
      venue(1,{score:5.9,menu:[{name:'Cơm tấm'}]}),
      venue(2,{score:1,point:{latitude:12.26,longitude:109.19},menu:[{name:'Bún bò đặc biệt'}]}),
      venue(3,{name:'Quán Bún bò Huế'}),
    ]),search({wish:'Bún bò Huế'}),now)
    const r=results(p,null,'presel')
    expect(r.main.map(x=>x.id)).toEqual([id(2),id(3)])
    expect(r.main.map(x=>x.match)).toEqual(['documented','name_hint'])
    expect(r.alternatives.map(x=>x.id)).toEqual([id(1)])
  })

  it('includes diverse venues, excludes known closed and keeps uncertain hours and reports visible',()=>{
    const p=prepare(catalogue([
      venue(1,{type:'seafood_restaurant',hours:fullHours(540,960),score:3}),
      venue(2,{type:'buffet',hours:fullHours(900,1080),score:6}),
      venue(3,{type:'fine_dining'}),
      venue(4,{type:'street_food',zones:['Đà Nẵng'],address:''}),
    ]),search({wish:'Hải sản'}),now)
    const out=results(p,null,'presel')
    expect(out.main.map(r=>r.id)).toEqual([id(1)])
    expect(out.alternatives.map(r=>r.id)).toEqual([id(3)])
    expect(out.alternatives[0]).toMatchObject({score:null,report:null,opening:'unknown'})
    expect(out.more).toBe(false)
  })

  it('moves from 5 to 10 or 20 km only as needed and excludes excluded IDs and far listings',()=>{
    const list=Array.from({length:9},(_,i)=>venue(i+1,{point:{latitude:12.24+(i<3?0:i<6?.064:i<8?.12:.30),longitude:109.19}}))
    const fields={mode:'gps',origin:point}
    const first=prepare(catalogue(list),search(fields),now)
    expect(first.radius).toBe(10)
    expect(first.candidates.length).toBe(6)
    const more=prepare(catalogue(list),search({...fields,seen:first.candidates.map(x=>x.card.id)}),now)
    expect(more.radius).toBe(20)
    expect(more.candidates.map(r=>r.card.id)).toEqual([id(7),id(8)])
    expect(prepare(catalogue(list),search({mode:'zone',zone:'Đà Nẵng'}),now).candidates).toHaveLength(0)
  })

  it('ranks the other wishes before scores and treats missing evidence as unknown',()=>{
    const list=[
      venue(1,{features:{air_conditioning:true,quiet:true,groups:true},score:1,capacity:20}),
      venue(2,{features:{air_conditioning:false},score:6,capacity:8}),
      venue(3,{features:{family_friendly:true},score:5}),
    ]
    const result = (wish:string)=>results(prepare(catalogue(list),search({wish,party:8}),now),null,'presel')
    expect(result('Quán yên tĩnh, có máy lạnh').main[0].id).toBe(id(1))
    expect(result('Quán yên tĩnh, có máy lạnh').alternatives.find(r=>r.id===id(2))?.unmet).toContain('máy lạnh')
    expect(result('Quán yên tĩnh, có máy lạnh').alternatives.find(r=>r.id===id(3))?.unknown).toContain('máy lạnh')
    expect(result('Tổ chức sinh nhật cho gia đình').main[0].id).toBe(id(3))
    expect(result('Quán bắt buộc có máy lạnh và yên tĩnh').main.map(r=>r.id)).toEqual([id(1)])
    expect(result('Salle privée chauffée obligatoire').unresolved).toBe(true)
    expect(result('Uniquement du bún bò').alternatives).toEqual([])
  })

  it('reserves complementary slots under the 20-candidate limit and shows fewer than six if needed',()=>{
    const list=Array.from({length:27},(_,i)=>venue(i+1,{
      score:4,menu:i<24?[{name:'Bún bò'}]:[{name:'Cơm tấm'}],
    }))
    const first=prepare(catalogue(list),search({wish:'Bún bò'}),now)
    expect(first.candidates).toHaveLength(20)
    expect([first.mainCount,first.altCount]).toEqual([4,2])
    const fewer=prepare(catalogue([list[0],list[24],list[25]]),search({wish:'Bún bò'}),now)
    expect([fewer.mainCount,fewer.altCount]).toEqual([1,2])
    const three=prepare(catalogue([...list.slice(0,3),...list.slice(24)]),search({wish:'Bún bò'}),now)
    expect([three.mainCount,three.altCount]).toEqual([3,3])
  })

  it('uses next meal or an exact valid time without accepting past dates or guessed timezones',()=>{
    const p=prepare(catalogue([venue(1)]),search({moment:'next'}),now)
    expect(p.visit.display).toBe('2026-11-30T12:00')
    expect(prepare(catalogue([]),search({moment:'custom',dateTime:'2026-12-01T17:15'}),now).visit.instant).toBe('2026-12-01T10:15:00.000Z')
    expect(()=>prepare(catalogue([]),search({moment:'custom',dateTime:'2026-02-31T18:00'}),now)).toThrow('invalidOutingTime')
    expect(()=>prepare(catalogue([]),search({moment:'custom',dateTime:'2026-11-30T09:00'}),now)).toThrow('invalidOutingTime')
  })

  it('does not return the same Google establishment via two organization records or a later page',()=>{
    const data=catalogue([venue(1,{placeId:'same'}),venue(2,{placeId:'same',score:2}),venue(3)])
    expect(prepare(data,search(),now).candidates.map(r=>r.card.id)).toEqual([id(2),id(3)])
    expect(prepare(data,search({seen:[id(2)]}),now).candidates.map(r=>r.card.id)).toEqual([id(3)])
  })
})

const choice = (id:string,group:string)=>({id,group,reason:'Une adresse adaptée.',cautions:[],unknown:[],unmet:[]})

it('checks IDs and their groups and rejects duplicate or oversized provider results',()=>{
  const p=prepare(catalogue([venue(1,{menu:[{name:'Bún bò'}]}),venue(2)]),search({wish:'Bún bò'}),now)
  expect(validatedChoices({choices:[choice('r1','main'),choice('r2','alternative')]},p)).toHaveLength(2)
  expect(validatedChoices({choices:[choice('r1','alternative')]},p)).toBeNull()
  expect(validatedChoices({choices:[choice('r3','main')]},p)).toBeNull()
  expect(validatedChoices({choices:[choice('r1','main'),choice('r1','main')]},p)).toBeNull()
  expect(providerRequest(p)).toMatchObject({model:'gpt-6.1-sol',reasoning:{effort:'low'},store:false})
  expect(providerRequest(p,'terra')).toMatchObject({model:'gpt-6.1-terra',reasoning:{effort:'high'}})
})

it('builds the cache identity from eligibility, group, language, origin, version and audience scope',async()=>{
  const keyed=async (fields={},restaurants=[venue(1)],scope='helpeat')=>{
    const p=prepare(catalogue(restaurants),search(fields),now)
    return searchIdentity(p,scope,providerRequest(p))
  }
  const normal=await keyed()
  expect(await keyed()).toBe(normal)
  expect(await keyed({locale:'fr'})).not.toBe(normal)
  expect(await keyed({party:5})).not.toBe(normal)
  expect(await keyed({seen:[id(1)]})).not.toBe(normal)
  expect(await keyed({},[venue(1,{hours:fullHours(900,1080)})])).not.toBe(normal)
  expect(await keyed({},[venue(1)],'home:'+id(40))).not.toBe(normal)
})

it('uses the latest valid report, retains corpus-changed evidence and refreshes the cache for a replacement',async()=>{
  const dated = recommendationSheet(id(1),{reservation:'Plusieurs avis évoquent un service lent.'})
  dated.stale = true
  dated.stale_reason = 'CORPUS_CHANGED'
  dated.publication!.stale = true
  dated.publication!.stale_reason = 'CORPUS_CHANGED'
  const invalid = structuredClone(dated)
  invalid.publication!.report_id = id(99)
  const replacement = structuredClone(dated)
  replacement.report_generated_at = '2026-11-30T01:00:00Z'
  replacement.publication!.generated_at = replacement.report_generated_at
  replacement.stale = false
  replacement.publication!.stale = false
  const withReports = (reportSheets:RestaurantSource['reportSheets'])=>prepare(catalogue([
    venue(1,{reportSheets,menu:[{name:'Hải sản'}]}),venue(2,{reportSheets:[]}),
  ]),search({wish:'Hải sản'}),now)
  const before = withReports([])
  const corrected = withReports([{score:6,sheet:invalid},{score:4,sheet:dated}])
  const current = withReports([{score:4,sheet:replacement},{score:4,sheet:dated}])
  const input = corrected.candidates[0].input
  expect(input).toMatchObject({menu:['Hải sản'],report:{analyzed_at:dated.report_generated_at,freshness:'corpus_changed',
    positive:expect.any(Array),negative:[expect.objectContaining({text:'Plusieurs avis évoquent un service lent.'})]}})
  expect(input.scores).toMatchObject({global:expect.any(String),quality:expect.any(String),service:expect.any(String),ambiance:expect.any(String)})
  expect(corrected.candidates[0].card).toMatchObject({score:4,report:{date:dated.report_generated_at}})
  expect(corrected.candidates[1].card).toMatchObject({score:null,report:null})
  expect(corrected.input.review_observations).toContain('do not guarantee current conditions')
  expect(current.candidates[0].input.report).toMatchObject({analyzed_at:replacement.report_generated_at,freshness:'current'})
  const key = (p:typeof before)=>searchIdentity(p,'helpeat',providerRequest(p,'terra'))
  expect(await key(before)).not.toBe(await key(corrected))
  expect(await key(current)).not.toBe(await key(corrected))
  expect(providerRequest(before,'terra').instructions).toBe(providerRequest(corrected,'terra').instructions)
})

it('rolls the production cache namespace even when the selected venues have no reports',async()=>{
  const data = catalogue([venue(1)])
  const prepared = prepare(data,search(),now)
  const oldKey = await searchIdentity(prepared,'helpeat',providerRequest(prepared,'terra'))
  const newKey = await searchIdentity(prepared,'helpeat:dated-reports-v1',providerRequest(prepared,'terra'))
  const receipts:Record<string,unknown>[]=[]
  const handler = restaurantV12Handler({
    authorize:async()=>({user:'owner',scope:'helpeat',organization:null}),
    catalogue:async()=>data, now:()=>now, model:'terra', cacheVersion:'dated-reports-v1',
    providerKey:()=> 'unit-fixture-key',
    reserve:async(_user,hash)=>{
      expect(hash).not.toBe(oldKey)
      expect(hash).toBe(newKey)
      return {state:'ok',result:{choices:[choice('r1','main')]}}
    },
    finish:async()=>{ throw Error('unexpected_provider_finish') },
    recordSearch:async(_user,receipt)=>{ receipts.push(receipt) },
    http:async()=>{ throw Error('unexpected_provider_call') },
  })
  const response=await handler(new Request('https://preview.example.test',{
    method:'POST',body:JSON.stringify({client:'helpeat',...search()}),
  }))
  expect(response.headers.get('X-Helpeat-Cache-Version')).toBe('dated-reports-v1')
  expect(await response.json()).toMatchObject({source:'cache'})
  expect(receipts).toMatchObject([{cache_version:'dated-reports-v1',report_count:0,sent_to_ai:false,cache_hit:true}])
})

it('authorizes each audience separately, caches one call and suppresses retries and empty searches',async()=>{
  const entries=new Map<string,{state:string;result?:unknown}>()
  const runIds=new Map<string,string>()
  let calls=0
  let failed=false
  const tracked:Record<string,unknown>[]=[]
  const searches:Record<string,unknown>[]=[]
  const handler=restaurantV12Handler({
    authorize:async(req,audience)=>{
      const token=req.headers.get('authorization')
      if (!token) throw Error('UNAUTHORIZED')
      if (audience.kind==='home' && (token!=='owner'||audience.organization!==id(51))) throw Error('FORBIDDEN')
      return {user:token,scope:audience.kind==='home'?'home:'+audience.organization:'helpeat',
        organization:audience.kind==='home'?audience.organization:null}
    },
    catalogue:async()=>catalogue([venue(1)]),now:()=>now,providerKey:()=> 'unit-fixture-key',
    prices:{input:2,cached:1,output:6},
    recordSearch:async(user,search)=>{ searches.push({user,...search}) },
    reserve:async(user,hash)=>{
      const key=user+hash
      if (entries.has(key)) return entries.get(key)!
      entries.set(key,{state:'pending'})
      const run=String(runIds.size)
      runIds.set(run,key)
      return {state:'reserved',id:run}
    },
    finish:async(run,result,metrics)=>{
      tracked.push(metrics)
      entries.set(runIds.get(run)!,{state:result?'ok':'failed',result})
    },
    http:async()=>{
      calls++
      if (failed) return new Response('',{status:500})
      return Response.json({status:'completed',model:'gpt-6.1-sol',usage:{input_tokens:120,output_tokens:30,
        output_tokens_details:{reasoning_tokens:20},input_tokens_details:{cached_tokens:10,cache_write_tokens:10,
          cache_write_tokens_details:{ttl_30m_tokens:8,ttl_12h_tokens:2}}},
        output:[{content:[{type:'output_text',text:JSON.stringify({choices:[choice('r1','main')]})}]}]})
    },
  })
  const run = (token:string|null, fields={})=>handler(new Request('https://preview.example.test',{
    method:'POST',headers:token?{authorization:token}:{},
    body:JSON.stringify({client:'helpeat',party:4,locale:'vi',wish:'',mode:'zone',zone:'Nha Trang',moment:'lunch',...fields}),
  }))
  expect((await run(null)).status).toBe(401)
  expect((await run('userA',{client:'home',organization:id(51)})).status).toBe(403)
  expect((await run('owner',{client:'home',organization:id(52)})).status).toBe(403)
  expect((await run('userA',{action:'access'})).status).toBe(200)
  expect(searches).toHaveLength(0)
  expect((await (await run('userA')).json()).source).toBe('ai')
  expect((await (await run('userA')).json()).source).toBe('cache')
  expect(calls).toBe(1)
  expect(tracked[0]).toMatchObject({estimated_usd:0.00042,candidates:1,results:1,reasoning_tokens:20})
  expect(searches[0]).toMatchObject({user:'userA',sent_to_ai:true,candidate_count:1,
    candidate_ids:[id(1)],recommended_ids:[id(1)],cache_hit:false,metrics:tracked[0]})
  expect(searches[1]).toMatchObject({user:'userA',sent_to_ai:false,cache_hit:true,metrics:null})
  expect((await (await run('userB')).json()).source).toBe('ai')
  expect(calls).toBe(2)
  await run('userB',{seen:[id(1)]})
  await run('userB',{wish:'Máy lạnh bắt buộc'})
  expect(calls).toBe(2)
  expect(searches.at(-1)).toMatchObject({user:'userB',candidate_count:0,sent_to_ai:false})
  failed=true
  expect((await (await run('owner',{client:'home',organization:id(51)})).json()).source).toBe('fallback')
  expect((await (await run('owner',{client:'home',organization:id(51)})).json()).source).toBe('fallback')
  expect(calls).toBe(3)
  expect(searches.at(-2)).toMatchObject({error:'provider_http',sent_to_ai:true})
  expect(searches.at(-1)).toMatchObject({error:'reservation_failed',sent_to_ai:false})
})
