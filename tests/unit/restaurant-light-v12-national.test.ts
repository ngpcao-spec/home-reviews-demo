// @vitest-environment node
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {expect,it} from 'vitest'
import {nationalDictionary,outingSearchBoxes,prepareNationalOutingBatch,type NationalSource}
  from '../../supabase/functions/_shared/restaurant-light-v12-national.ts'
import {readNationalOutingE} from '../../supabase/functions/_shared/restaurant-light-v12-national-read.ts'
import {buildOutingSearchIndexE,prepare,providerRequest,readSearch,results,validatedChoices,type Catalogue}
  from '../../supabase/functions/_shared/restaurant-light-v12.ts'
import {projectLightV12D,type MenuPublicationD} from '../../supabase/functions/_shared/restaurant-light-v12-d.ts'
import {distanceMetres} from '../../supabase/functions/_shared/restaurant-recommendation-engine-v1.ts'

const uid=(i:number)=>'50000000-0000-4000-8000-'+String(i).padStart(12,'0')
const org=uid(50)
const local=(i:number,name:string,menu:string[],zone='Nha Trang'):NationalSource=>({
  venue:{id:uid(i),name,menu:menu.map(name=>({name})),zones:[zone],address:zone+', Khánh Hòa, Việt Nam',
    point:{latitude:12.24,longitude:zone==='Nha Trang'?109.19:109.38},placeId:'fixture-'+i,reportSheets:[]},
  organization:org,scope:'establishment:'+uid(i),dishes:[],reportsFr:[],evidence:[],
})
const date=new Date('2026-12-21T08:44:40Z')
const base={party:2,locale:'vi',mode:'zone',zone:'Nha Trang',moment:'dinner',visitDateTime:'2026-12-21T19:00',seen:[]}

it('uses an inclusive envelope for the exact E distance including date-line and polar searches',()=>{
  for(const origin of [{latitude:12.24,longitude:109.19},{latitude:0,longitude:179.99},{latitude:89.99,longitude:20}]) {
    const boxes=outingSearchBoxes(origin)
    const inside=({latitude,longitude}:typeof origin)=>boxes.some(([west,south,east,north])=>
      west<=longitude&&longitude<=east&&south<=latitude&&latitude<=north)
    for(let a=-3;a<=3;a++) for(let b=-30;b<=30;b++) {
      const point={latitude:Math.min(90,origin.latitude+a*.059),longitude:((origin.longitude+b*.075+540)%360)-180}
      if(Math.round(distanceMetres(origin,point))<=20_000) expect(inside(point)).toBe(true)
    }
  }
})

async function database() {
  const db=await PGlite.create()
  await db.exec(readFileSync('tests/fixtures/helpeat-outing-fast-sources.sql','utf8'))
  await db.exec(`alter table private.restaurant_dishes alter column dish_id type uuid using null::uuid;
    alter table private.restaurant_dishes add column enabled boolean not null default true`)
  await db.exec(readFileSync('supabase/migrations/20261221120330_helpeat_outing_national_catalogue.sql','utf8'))
  const value=async <T>(sql:string,args:unknown[]=[]) => (await db.query<{value:T}>(sql,args)).rows[0].value
  const day=await value<string>("select ((now() at time zone 'Asia/Ho_Chi_Minh')::date)::text value")
  async function start(offset:number,expected:number,dictionary:Catalogue['dishTerms']) {
    return value<string>(`select private.helpeat_outing_national_begin($1::date+$2::int,
      (($1::date+$2::int)::timestamp at time zone 'Asia/Ho_Chi_Minh')-interval '13 minutes 45 seconds',
      $3,$4,$5,false) value`,[day,offset,'fixture-'+offset,expected,JSON.stringify(nationalDictionary(dictionary))])
  }
  async function page(release:string,offset:number,rows:({id:string;data?:NationalSource;material?:string})[]) {
    return value<number>(`with payload as (
      select jsonb_agg(case when item ? 'data' then item||jsonb_build_object('material',
        private.helpeat_outing_national_hash(item->'data')) else item end order by position) data
      from jsonb_array_elements($3) with ordinality p(item,position)
    ) select private.helpeat_outing_national_capture_page($1,$2,data) value from payload`,
    [release,'fixture-'+offset,JSON.stringify(rows)])
  }
  async function register(sources:NationalSource[]) {
    for(const r of sources) await db.query('insert into public.establishments values($1,$2,$3,true) on conflict do nothing',
      [r.venue.id,r.organization,r.venue.placeId])
  }
  async function activate(release:string,offset:number) {
    await db.query(`update private.helpeat_outing_national_release set ready_at=cutoff+interval '1 minute' where id=$1 and ready_at is not null`,[release])
    return value<string|null>(`select private.helpeat_outing_national_activate(
      (($1::date+$2::int)::timestamp at time zone 'Asia/Ho_Chi_Minh')) value`,[day,offset])
  }
  function rpc<T>(action:string,p:Record<string,unknown>) {
    if(action==='claim') return value<T>('select public.helpeat_outing_national_claim($1,$2,$3) value',[p.p_release,p.p_limit,p.p_bytes])
    if(action==='proofs') return value<T>('select public.helpeat_outing_national_proofs($1) value',[p.p_keys])
    if(action==='finish') return value<T>('select public.helpeat_outing_national_finish($1,$2) value',[p.p_release,JSON.stringify(p.p_results)])
    if(action==='index') return value<T>('select public.helpeat_outing_national_index($1,$2,$3,$4,$5,$6,$7,$8,$9) value',
      [p.p_language,p.p_pin,p.p_started_at,JSON.stringify(p.p_boxes),p.p_zone,p.p_seen,p.p_words,p.p_texts,p.p_discovery])
    if(action==='details') return value<T>('select public.helpeat_outing_national_details($1,$2,$3,$4) value',
      [p.p_language,p.p_pin,p.p_ids,JSON.stringify(p.p_guards)])
    if(action==='check') return value<T>('select public.helpeat_outing_national_check($1,$2,$3) value',
      [p.p_pin,p.p_ids,JSON.stringify(p.p_guards)])
    throw Error('Unexpected catalogue RPC')
  }
  const http=async (url:RequestInfo|URL,init?:RequestInit)=>Response.json(await rpc(
    String(url).split('_').at(-1)!,JSON.parse(init!.body as string)))
  return {db,value,start,page,register,activate,rpc,http}
}

it('publishes a delta, fences a stale lease, preserves a pin and guards previously selected places',async()=>{
  const lab=await database()
  try {
    const sources=[local(1,'Hải Sản Mới',['Tôm sú nướng','Bún cá']),local(2,'Cơm Việt',['Cơm gà']),
      local(3,'Cà nướng',['Bún cà'],'Cam Ranh')]
    await lab.register(sources)
    const first=await lab.start(-1,sources.length,[])
    await lab.page(first,-1,sources.slice(0,2).map(data=>({id:data.venue.id,data})))
    await expect(lab.value('select private.helpeat_outing_national_seal($1,$2) value',[first,'fixture--1'])).rejects.toThrow('Incomplete')
    await expect(lab.page(first,3,[{id:uid(3),data:sources[2]}])).rejects.toThrow('Invalid catalogue page')
    await lab.page(first,-1,[{id:uid(3),data:sources[2]}])
    await lab.value('select private.helpeat_outing_national_seal($1,$2) value',[first,'fixture--1'])
    const [old]=await lab.rpc<{lease:string;venue:string}[]>('claim',{p_release:first,p_limit:1,p_bytes:100000})
    await lab.db.query("update private.helpeat_outing_national_work set lease_until=now()-interval '1 second' where release=$1 and venue=$2",[first,old.venue])
    const initial=await prepareNationalOutingBatch(lab.rpc,first,{limit:3})
    expect(initial).toMatchObject({completed:3,retries:1})
    expect(await lab.value('select private.helpeat_outing_national_ready($1) value',[first])).toBe(true)
    expect(await lab.activate(first,-1)).toBe(first)
    const second=await lab.start(0,2,[])
    const changed=structuredClone(sources[0])
    changed.venue.photo='https://example.invalid/new.jpg'
    const material=await lab.value<string>(`select material value from private.helpeat_outing_national_version where venue=$1`,[uid(2)])
    await lab.page(second,0,[{id:uid(1),data:changed},{id:uid(2),material}])
    await lab.value('select private.helpeat_outing_national_seal($1,$2) value',[second,'fixture-0'])
    expect((await prepareNationalOutingBatch(lab.rpc,second))).toMatchObject({completed:1,reusedProofs:1,reusedRankings:2})
    expect(await lab.value('select private.helpeat_outing_national_ready($1) value',[second])).toBe(true)
    expect(await lab.activate(second,0)).toBe(second)
    expect(await lab.value('select count(*)::int value from private.helpeat_outing_national_version where venue=$1',[uid(2)])).toBe(1)
    expect(await lab.value('select count(*)::int value from private.helpeat_outing_national_member where last_generation is null')).toBe(2)

    const E=readSearch({...base,wish:'Tôm nướng'},true,true)
    const firstSearch=await readNationalOutingE('https://fixture.invalid','test',E,()=>date,{pin:first,received:new Date()},
      undefined,lab.http)
    const newSearch=await readNationalOutingE('https://fixture.invalid','test',E,()=>date,{pin:null,received:new Date()},
      undefined,lab.http)
    expect(firstSearch.publication).toBe(first)
    expect(newSearch.publication).toBe(second)
    expect(newSearch.prepared.candidates.map(c=>c.card.id)).toContain(uid(1))
    const continuation=await readNationalOutingE('https://fixture.invalid','test',
      readSearch({...base,wish:'Tôm nướng',seen:[uid(1)],seenPlaceIds:['fixture-1']},true,true),
      ()=>date,{pin:first,received:new Date()},undefined,lab.http)
    expect(continuation.publication).toBe(first)
    expect(continuation.prepared.candidates.map(c=>c.card.id)).not.toContain(uid(1))
    await firstSearch.verify()
    await lab.db.query('insert into private.helpeat_outing_national_withdrawn values($1)',[uid(1)])
    await expect(newSearch.verify()).rejects.toThrow('outingRefreshResults')
    expect((await readNationalOutingE('https://fixture.invalid','test',E,()=>date,{pin:second,received:new Date()},
      undefined,lab.http)).prepared.candidates).toHaveLength(0)

    const abandoned=JSON.stringify(Array.from({length:6},(_,ordinal)=>({language:'*',kind:0,ordinal,
      plain:'fixture '+ordinal,alternate:'',len:9,key:'fixture '+ordinal,label:'fixture '+ordinal})))
    const lexicon=await lab.value<string>('select private.helpeat_outing_national_put_lex($1) value',[abandoned])
    await lab.value('select private.helpeat_outing_national_prune(2) value')
    expect(await lab.value('select count(*)::int value from private.helpeat_outing_national_term where lexicon=$1',[lexicon])).toBe(4)
    expect(await lab.value('select private.helpeat_outing_national_put_lex($1) value',[abandoned])).toBe(lexicon)
    expect(await lab.value('select count(*)::int value from private.helpeat_outing_national_term where lexicon=$1',[lexicon])).toBe(6)
    expect(await lab.value('select release value from private.helpeat_outing_national_active')).toBe(second)
  } finally {await lab.db.close()}
},30000)

const filename=process.env.HELPEAT_OUTING_AUDIT_SNAPSHOT
it.skipIf(!filename)('matches the twelve archived scenarios through the regional SQL and Edge reader',async()=>{
  const stored=JSON.parse(readFileSync(filename!,'utf8').replace(/^\uFEFF/u,'')).rows[0] as {catalogue:Catalogue;evidence:MenuPublicationD[]}
  const all=projectLightV12D(stored.catalogue,stored.evidence)
  const lab=await database()
  try {
    const venues=stored.catalogue.restaurants.slice().sort((a,b)=>a.id.localeCompare(b.id))
    const rows=venues.map(venue=>({venue,organization:org,scope:'establishment:'+venue.id,dishes:[],
      reportsFr:venue.reportSheets??[],evidence:stored.evidence.filter(p=>p.establishmentId===venue.id)}))
    await lab.register(rows)
    const release=await lab.start(0,rows.length,stored.catalogue.dishTerms)
    for(let i=0;i<rows.length;i+=36) await lab.page(release,0,rows.slice(i,i+36).map(data=>({id:data.venue.id,data})))
    await lab.value('select private.helpeat_outing_national_seal($1,$2) value',[release,'fixture-0'])
    for(let count=0;count<rows.length;) {
      const batch=await prepareNationalOutingBatch(lab.rpc,release,{limit:8})
      expect(batch.completed).toBeGreaterThan(0)
      count+=batch.completed
    }
    expect(await lab.value('select private.helpeat_outing_national_ready($1) value',[release])).toBe(true)
    expect(await lab.activate(release,0)).toBe(release)
    const now=new Date('2026-12-11T06:36:42Z')
    for(const [wish,locale] of [['Hai san tuoi','vi'],['Tom nuong','vi'],['Nha hang am cung','vi'],
      ['Hải sản tươi, không gian ấm cúng','vi'],['Hải sản nhưng không ăn tôm','vi'],['Không muốn nhạc sống','vi'],
      ['Không cần máy lạnh','vi'],['Pizza','vi'],['','vi'],['Restaurant chaleureux','fr'],
      ['Restaurant calme, terrasse si possible','fr'],['Salle privée obligatoire','fr']]) {
      const search=readSearch({...base,wish,locale,visitDateTime:'2026-12-11T19:00'},true,true)
      const legacy=prepare(all,search,now,'helpeat','menu_v14',{refined:true,specialtyD:true,criteriaE:true})
      const output=await readNationalOutingE('https://fixture.invalid','test',search,()=>now,
        {pin:release,received:new Date()},undefined,lab.http)
      expect(output.prepared.candidates.map(c=>[c.card.id,c.group,c.preferredDishes])).toEqual(
        legacy.candidates.map(c=>[c.card.id,c.group,c.preferredDishes]))
      expect(providerRequest(output.prepared,'terra','compact_v1')).toEqual(providerRequest(legacy,'terra','compact_v1'))
      const sample={choices:legacy.candidates.slice(0,1).map(c=>({id:c.id,group:c.group,reason:c.card.name,
        cautions:[],unknown:[],unmet:[],dish_refs:c.preferredDishes.slice(0,1)}))}
      expect(results(output.prepared,validatedChoices(sample,output.prepared),'ai',true)).toEqual(
        results(legacy,validatedChoices(sample,legacy),'ai',true))
      await output.verify()
    }
    expect(buildOutingSearchIndexE(all,'vi').version).toBe('outing-e-index-1')
  } finally {await lab.db.close()}
},240000)
