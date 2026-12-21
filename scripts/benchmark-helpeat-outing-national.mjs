import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {nationalPgDriver,pgPreparationRpc} from './helpeat-outing-national.mjs'
import {splitNationalCaptureRecords} from './helpeat-outing-national-source.mjs'
import {nationalDictionary,outingSearchBoxes,prepareNationalOutingBatch,prepareNationalVenue}
  from '../supabase/functions/_shared/restaurant-light-v12-national.ts'
import {outingLexicalProbe,readSearch,providerRequest}
  from '../supabase/functions/_shared/restaurant-light-v12.ts'
import {readNationalOutingE} from '../supabase/functions/_shared/restaurant-light-v12-national-read.ts'

const [port,inputFile,outputFile,volumeText]=process.argv.slice(2)
const volume=Number(volumeText)
if(!/^\d{4,5}$/.test(port)||!inputFile||!outputFile||![250,1000,5000,10000,20000].includes(volume)) {
  throw Error('Usage: node scripts/benchmark-helpeat-outing-national.mjs <local port> <private archive JSON> <output JSON> <volume>')
}
const [{Pool},archive]=[await nationalPgDriver(),JSON.parse(readFileSync(inputFile,'utf8'))]
const credentials={host:'127.0.0.1',port:Number(port),user:'phase1_audit'}
const fixture=`helpeat_outing_national_${process.pid}_${volume}`
const profile=process.env.HELPEAT_OUTING_BENCH_TRACE??''
if(profile&&!/^[a-z][a-z0-9_]{0,23}$/.test(profile)) throw Error('Invalid local trace name')
const pageBytes=Number(process.env.HELPEAT_OUTING_BENCH_CAPTURE_BYTES??0)
if(!Number.isSafeInteger(pageBytes)||pageBytes<0) throw Error('Invalid local capture byte limit')
const control=new Pool({...credentials,database:'postgres',application_name:profile?profile+'_setup':undefined})
const pools=new Map()
function poolFor(phase) {
  const key=profile?phase:'baseline'
  if(!pools.has(key)) pools.set(key,new Pool({...credentials,database:fixture,max:14,
    application_name:profile?profile+'_'+key:undefined}))
  return pools.get(key)
}
let pool=poolFor('setup')
const switchPhase=phase=>{pool=poolFor(phase)}
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const query=(sql,values)=>pool.query(sql,values)
const scalar=async (sql,values)=> (await query(sql,values)).rows[0]?.value
const org='40000000-0000-4000-8000-000000000001'
const id=n=>'60000000-0000-4000-8000-'+String(n+1).padStart(12,'0')
const dishesByVenue=new Map(archive.evidence.map(e=>[e.establishmentId,e]))
const baseTemplate=archive.raw.restaurants.slice(0,121).map(venue=>{
  const scope='establishment:'+venue.id
  const evidence=dishesByVenue.has(venue.id)?[dishesByVenue.get(venue.id)]:[]
  const material={venue,organization:org,scope,reportsFr:venue.reportSheets??[],evidence,
    dishes:evidence.flatMap(p=>p.offers.map(o=>o.dishId)).filter(x=>/^[0-9a-f-]{36}$/i.test(x))}
  return {material,prepared:prepareNationalVenue(material)}
})

const cities=[
  [12.24,109.19,'Nha Trang'],[21.03,105.84,'Hà Nội'],[10.78,106.69,'Hồ Chí Minh'],[16.05,108.21,'Đà Nẵng'],
  [20.85,106.67,'Hải Phòng'],[10.04,105.78,'Cần Thơ'],[16.47,107.59,'Huế'],[13.77,109.22,'Quy Nhơn'],
  [11.95,108.44,'Đà Lạt'],[10.34,107.08,'Vũng Tàu'],[10.98,106.65,'Thủ Dầu Một'],[15.12,108.80,'Quảng Ngãi'],
  [14.36,108.0,'Kon Tum'],[12.68,108.05,'Buôn Ma Thuột'],[19.81,105.77,'Thanh Hóa'],[18.68,105.69,'Vinh'],
  [20.25,105.98,'Ninh Bình'],[22.31,104.08,'Lào Cai'],[21.33,103.91,'Sơn La'],[22.66,106.26,'Cao Bằng'],
]
const route=n=>n<74?cities[0]:cities[1+(n-74)%19]
function venueSource(n,change=0) {
  const template=baseTemplate[n%baseTemplate.length].material
  const [lat,lon,city]=route(n)
  const {id:previous}=template.venue
  const key=id(n),placeId='synthetic-'+n
  const updateSheets=items=>items?.map(item=>({...item,sheet:{...item.sheet,establishment_id:key}}))
  const point={latitude:lat+((n%97)-48)*0.0018,longitude:lon+((n%89)-44)*0.0018}
  const venue={...template.venue,id:key,name:`Restaurant de test ${n+1}`,
    address:`Quartier test, ${city}, Việt Nam`,zones:[city],placeId,point,
    reportSheets:updateSheets(template.venue.reportSheets),
    ...(change%3===1?{photo:'https://example.invalid/image-'+change+'-'+n+'.jpg'}:{})}
  if(change%3===2) venue.homeReviewCount=(venue.homeReviewCount??0)+change
  if(change%3===0 && change) venue.menu=[...(venue.menu??[]),{name:'Cơm rau thử nghiệm '+change}]
  return {...template,venue,scope:'establishment:'+key,reportsFr:updateSheets(template.reportsFr),
    evidence:template.evidence.map(p=>p.establishmentId===previous?{...p,establishmentId:key}:p)}
}
function preparedFixture(source,n,change=0) {
  // The same archived menu/report profiles are repeated at the different
  // sizes. Time real compilation separately, and transfer the compiled
  // fixture for exact SQL, WAL, storage and spatial measurements.
  const original=baseTemplate[n%baseTemplate.length].prepared
  if(change && change%3===0) return prepareNationalVenue(source)
  const {venue}=source
  const patchIndex=part=>({...part,venue:{...part.venue,id:venue.id,name:venue.name,address:venue.address,zones:venue.zones,
    point:venue.point,placeId:venue.placeId},rank:part.rank})
  return {...original,venue:venue.id,place_id:venue.placeId,scope:source.scope,longitude:venue.point.longitude,latitude:venue.point.latitude,
    regions:['quartier','test','quartier test',...outingLexicalProbe(venue.zones[0]).texts,venue.zones[0].normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d')],
    zones:venue.zones,parts:{...original.parts,core:{...original.parts.core,id:venue.id,name:venue.name,address:venue.address,
      zones:venue.zones,point:venue.point,placeId:venue.placeId},
      images:{photo:venue.photo},rating:{homeScore:venue.homeScore,homeReviewCount:venue.homeReviewCount},
      reportsVi:{reportSheets:venue.reportSheets},reportsFr:{reportSheets:source.reportsFr},
      indexVi:patchIndex(original.parts.indexVi),indexFr:patchIndex(original.parts.indexFr),
      discoveryVi:patchIndex(original.parts.discoveryVi),discoveryFr:patchIndex(original.parts.discoveryFr)}}
}
const median=a=>{const b=[...a].sort((x,y)=>x-y);return b[Math.floor(b.length/2)]}
const bytes=x=>Buffer.byteLength(JSON.stringify(x))
const now=new Date('2026-12-21T08:44:40Z')
const baseSearch={party:2,locale:'vi',mode:'gps',origin:{latitude:12.24,longitude:109.19},
  moment:'dinner',visitDateTime:'2026-12-21T19:00',seen:[]}
const analysed=['Hai san tuoi','Tom nuong','Nha hang am cung','']

await control.query('create database '+fixture)
try {
  await query(read('tests/fixtures/helpeat-outing-fast-sources.sql')
    .replace(/^create role anon; create role authenticated; create role service_role;\r?\n/m,''))
  await query(`alter table private.restaurant_dishes alter column dish_id type uuid using null::uuid;
    alter table private.restaurant_dishes add column enabled boolean not null default true;`)
  await query(read('supabase/migrations/20261221120330_helpeat_outing_national_catalogue.sql'))
  const dictionary=JSON.stringify(nationalDictionary(archive.raw.dishTerms))
  const releaseInfo=[]
  const known=new Map()
  const capturePageSql=`
    with payload as (
      select jsonb_agg(case when record ? 'data' then record||jsonb_build_object('material',
        private.helpeat_outing_national_hash(record->'data')) else record end order by ord) data
      from jsonb_array_elements($3::jsonb) with ordinality p(record,ord)
    )
    select private.helpeat_outing_national_capture_page($1,$2,payload.data) value from payload`
  const scenario=async (label,step,population,changed,withhold=false)=>{
    switchPhase('capture')
    const phaseStart=performance.now(),walStart=await scalar('select pg_current_wal_insert_lsn() value')
    const day=await scalar("select ((now() at time zone 'Asia/Ho_Chi_Minh')::date-8+$1::int)::text value",[step])
    const before=await scalar('select release value from private.helpeat_outing_national_active')
    const snapshot='virtual-mvcc-'+step
    const release=await scalar(`select private.helpeat_outing_national_begin(
      $1,($1::date::timestamp at time zone 'Asia/Ho_Chi_Minh')-interval '13 minutes 37 seconds',
      $2,$3,$4,false) value`,[day,snapshot,population,dictionary])
    let transferred=0
    for(let cursor=0;cursor<population;cursor+=160) {
      const values=Array.from({length:Math.min(160,population-cursor)},(_,i)=>{
        const n=cursor+i
        return changed.has(n)?{id:id(n),data:venueSource(n,changed.get(n))}:{id:id(n),material:known.get(n)}
      })
      let captured=0
      const pages=pageBytes?splitNationalCaptureRecords(values.map(value=>JSON.stringify(value)),pageBytes)
        :[JSON.stringify(values)]
      for(const page of pages) {
        transferred+=Buffer.byteLength(page)
        captured+=await scalar(capturePageSql,[release,snapshot,page])
      }
      assert.equal(captured,values.length)
      const additions=values.filter((item,i)=>!known.has(cursor+i))
      if(additions.length) {
        await query(`insert into public.establishments(id,organization_id,place_id,active)
          select id,$2,record#>>'{venue,placeId}',true from jsonb_to_recordset($1) a(id uuid,record jsonb)`,
        [JSON.stringify(additions.map(x=>({id:x.id,record:x.data}))),org])
      }
    }
    await query('select private.helpeat_outing_national_seal($1,$2)',[release,snapshot])
    const captureMs=performance.now()-phaseStart
    const pending=await scalar(`select count(*)::int value from private.helpeat_outing_national_work
      where release=$1 and not remove and version is null`,[release])
    const reused=population-pending
    switchPhase('compilation')
    const workStart=performance.now()
    let reusedProofs=0,retries=0,workerCpu=null
    if(!withhold&&step===0) {
      const expired=(await scalar("select public.helpeat_outing_national_claim($1,1,1000000) value",[release]))[0]
      await query("update private.helpeat_outing_national_work set lease_until=now()-interval '1 second' where release=$1 and venue=$2",[release,expired.venue])
      // An older bailing worker cannot finalize a job after its lease.
      assert.equal(await scalar('select public.helpeat_outing_national_finish($1,$2) value',[release,JSON.stringify([
        {venue:expired.venue,lease:expired.lease,output:{},proof_key:null},
      ])]),0)
    }
    if(!withhold&&pending>0) {
      const cpu=process.cpuUsage(),rss=process.memoryUsage().rss
      const example=await prepareNationalOutingBatch(pgPreparationRpc(pool),release,{limit:8})
      const usage=process.cpuUsage(cpu)
      workerCpu={real_worker:example,cpu_ms:(usage.user+usage.system)/1000,rss_before_bytes:rss,
        rss_after_bytes:process.memoryUsage().rss}
      reusedProofs=example.reusedProofs
      retries=example.retries
      const {rows:changedHeaders}=await query(`select venue,material from private.helpeat_outing_national_work
        where release=$1 and not remove`,[release])
      for(const row of changedHeaders) known.set(Number(row.venue.split('-').at(-1))-1,row.material)
      let lastVenue=null
      for(;;) {
        const {rows:prep}=await query(`select venue,material,input from private.helpeat_outing_national_work where release=$1
          and not remove and version is null and ($2::uuid is null or venue>$2) order by venue limit 80`,[release,lastVenue])
        if(!prep.length) break
        lastVenue=prep.at(-1).venue
        const inputs=prep.map(row=>{
          const n=Number(row.venue.split('-').at(-1))-1
          known.set(n,row.material)
          return {venue:row.venue,material:row.material,
            data:preparedFixture(row.input,n,changed.get(n))}
        })
        await query(`with inserted as materialized (
          select a.venue,private.helpeat_outing_national_store_version(a.venue,a.material,a.data,null) version
          from jsonb_to_recordset($2) a(venue uuid,material text,data jsonb)
        ) update private.helpeat_outing_national_work as w set version=a.version,input=null
          from inserted a where w.release=$1 and w.venue=a.venue and w.version is null`,[release,JSON.stringify(inputs)])
      }
    }
    const prepMs=performance.now()-workStart
    switchPhase('consolidation')
    const consolidateStarted=performance.now()
    const ready=await scalar('select private.helpeat_outing_national_ready($1) value',[release])
    assert.equal(ready,!withhold)
    if(ready) {
      await query(`update private.helpeat_outing_national_release set ready_at=cutoff+interval '1 minute' where id=$1`,[release])
    }
    const active=await scalar("select private.helpeat_outing_national_activate($1::date::timestamp at time zone 'Asia/Ho_Chi_Minh') value",[day])
    if(withhold) {
      assert.equal(active,null)
      assert.equal(await scalar('select release value from private.helpeat_outing_national_active'),before)
    } else assert.equal(active,release)
    const consolidateMs=performance.now()-consolidateStarted
    const wal=Number(await scalar('select pg_wal_lsn_diff(pg_current_wal_insert_lsn(),$1) value',[walStart]))
    const storage=await scalar(`select jsonb_object_agg(relname,pg_total_relation_size(oid)) value
      from pg_class where relnamespace='private'::regnamespace and relkind='r' and relname like 'helpeat_outing_national_%'`)
    const result={label,population,reused,reconstructed:withhold?0:pending,pending:withhold?pending:0,
      release,capture_ms:captureMs,preparation_ms:prepMs,consolidation_ms:consolidateMs,source_bytes:transferred,
      wal_bytes:wal,storage,actual_worker_sample:workerCpu,actual_sample_reused_proofs:reusedProofs,retries}
    releaseInfo.push(result)
    process.stdout.write(JSON.stringify({volume,label,reconstructed:result.reconstructed,reused,ms:performance.now()-phaseStart})+'\n')
    return result
  }
  const changes=(n,revision,from=0)=>new Map(Array.from({length:n},(_,i)=>[from+i,revision]))
  await scenario('initial',0,volume,changes(volume,0))
  await scenario('no_change',1,volume,new Map())
  await scenario('1_percent',2,volume,changes(Math.max(1,Math.round(volume*.01)),1))
  await scenario('5_percent',3,volume,changes(Math.round(volume*.05),2))
  await scenario('20_percent',4,volume,changes(Math.round(volume*.2),3))
  const added=Math.round(volume*.2)
  const last=await scenario('new_restaurants',5,volume+added,changes(added,0,volume))
  await scenario('missing_midnight',6,volume+added,changes(1,7),true)
  switchPhase('setup')
  await query('analyze')
  switchPhase('search')

  const simulateRpc=async (url,params)=>{
    const operation=new URL(url).pathname.split('_').at(-1)
    const p=JSON.parse(params.body)
    const result=operation==='index'?await scalar('select public.helpeat_outing_national_index($1,$2,null,$3,$4,$5,$6,$7,$8) value',
      [p.p_language,p.p_pin,JSON.stringify(p.p_boxes),p.p_zone,p.p_seen,p.p_words,p.p_texts,p.p_discovery])
      : operation==='details'?await scalar('select public.helpeat_outing_national_details($1,$2,$3,$4) value',
        [p.p_language,p.p_pin,p.p_ids,JSON.stringify(p.p_guards)])
        : await scalar('select public.helpeat_outing_national_check($1,$2,$3) value',[p.p_pin,p.p_ids,JSON.stringify(p.p_guards)])
    return Response.json(result)
  }
  const reads=[]
  async function search(label,wish,values={}) {
    const candidates=readSearch({...baseSearch,...values,wish},true,true)
    const timing=[]
    for(let i=0;i<3;i++) {
      const began=performance.now(),cpu=process.cpuUsage();let diagnostics
      const output=await readNationalOutingE('http://127.0.0.1','offline',candidates,()=>now,{pin:null,received:new Date()},
        row=>{diagnostics=row},simulateRpc)
      assert.equal(output.publication,last.release)
      await output.verify()
      const request=providerRequest(output.prepared,'terra','compact_v1')
      const used=process.cpuUsage(cpu)
      timing.push({total_ms:performance.now()-began,node_cpu_ms:(used.user+used.system)/1000,rss_bytes:process.memoryUsage().rss,
        prompt_bytes:bytes(request),candidates:output.prepared.candidates.length,...diagnostics})
    }
    const result={label,wish,results:timing,median_ms:median(timing.map(x=>x.total_ms)),
      median_sql_ms:median(timing.map(x=>x.sql_ms)),median_bytes:median(timing.map(x=>x.bytes))}
    reads.push(result)
    return result
  }
  for(const wish of analysed) await search('Nha Trang GPS',wish)
  await search('Nha Trang zone','Nha hang am cung',{mode:'zone',zone:'Nha Trang',origin:null})
  await search('Hồ Chí Minh dense','',{mode:'zone',zone:'Hồ Chí Minh',origin:null})
  const held=await Promise.all(Array.from({length:3},()=>pool.connect()))
  try {
    for(let i=0;i<held.length;i++){
      await held[i].query('begin')
      await held[i].query(`insert into private.helpeat_common_changes values($1,$2,7,null)`,[id(i),i+1])
    }
    await Promise.all(Array.from({length:10},(_,i)=>search('readers during three writes','Tom nuong',{locale:i%2?'fr':'vi'})))
  } finally { for(const c of held){await c.query('rollback');c.release()} }
  const disk=await scalar(`select jsonb_build_object('reads',blks_read,'hits',blks_hit,'temporary_files',temp_files,'temporary_bytes',temp_bytes,
    'wal_bytes',(select wal_bytes from pg_stat_wal),'settings',current_setting('track_io_timing')) value
    from pg_stat_database where datname=current_database()`)
  const cleanup=[]
  if(profile) {
    switchPhase('cleanup')
    for(let i=0;i<4;i++) {
      const started=performance.now()
      const result=await scalar('select private.helpeat_outing_national_prune(250) value')
      cleanup.push({ms:performance.now()-started,result})
    }
  }
  writeFileSync(outputFile,JSON.stringify({volume,final_population:volume+added,provider_calls:0,
    captures:releaseInfo,reads,disk,synthetic_templates:baseTemplate.length,
    ...(profile?{trace:profile,cleanup,capture_page_bytes:pageBytes||null}:{} )},null,2)+'\n')
} finally {
  await Promise.all([...pools.values()].map(connection=>connection.end()))
  await control.query('drop database if exists '+fixture)
  await control.end()
}
