import assert from 'node:assert/strict'
import {Buffer} from 'node:buffer'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import process from 'node:process'
import {nationalPgDriver,pgPreparationRpc} from './helpeat-outing-national.mjs'
import {splitNationalCaptureRecords} from './helpeat-outing-national-source.mjs'
import {nationalDictionary,prepareNationalOutingBatch} from '../supabase/functions/_shared/restaurant-light-v12-national.ts'
import {readNationalOutingE} from '../supabase/functions/_shared/restaurant-light-v12-national-read.ts'
import {providerRequest,readSearch} from '../supabase/functions/_shared/restaurant-light-v12.ts'

const [portText,archiveFile,outputFile,preset='full']=process.argv.slice(2)
const port=Number(portText)
const profiling=/^(profile|hosted-fixture)-(249|1000|5000)$/.exec(preset)
if(!Number.isSafeInteger(port)||port<1024||port>65535||!archiveFile||!outputFile||(!profiling&&!['full','smoke'].includes(preset))) {
  throw Error('Use the local port, private archive, output file and full, smoke, profile-<volume> or hosted-fixture-<volume>')
}
const population=profiling?Number(profiling[2]):preset==='full'?5000:250
const changed=profiling?Math.floor(population*.8):preset==='full'?4000:120
const early=Math.round(changed*.875)
const dense=Math.round(population*.18)
const {Pool}=await nationalPgDriver()
const settings={host:'127.0.0.1',port,user:'phase1_audit'}
const database='helpeat_national_qual_'+process.pid
const trace='nq'+preset
const control=new Pool({...settings,database:'postgres',application_name:trace+'_setup'})
const connections=new Map()
function pool(phase) {
  if(!connections.has(phase)) connections.set(phase,new Pool({...settings,database,
    application_name:trace+'_'+phase,max:phase==='search'?16:4}))
  return connections.get(phase)
}
const run=(phase,sql,args)=>pool(phase).query(sql,args)
const scalar=async(phase,sql,args)=>(await run(phase,sql,args)).rows[0].value
const sourceFile=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const id=n=>'69000000-0000-4000-8000-'+String(n+1).padStart(12,'0')
const org='69000000-0000-4000-9000-000000000001'
const source=JSON.parse(readFileSync(archiveFile,'utf8'))
const profiles=source.raw.restaurants.slice(0,121)
const evidence=new Map(source.evidence.map(entry=>[entry.establishmentId,entry]))
const known=new Map()
const cities=[
  ['Hồ Chí Minh',10.78,106.69],['Nha Trang',12.24,109.19],['Hà Nội',21.03,105.84],
  ['Đà Nẵng',16.05,108.21],['Cần Thơ',10.04,105.78],['Hải Phòng',20.85,106.67],
]
const visitClock=new Date('2026-12-21T08:44:40Z')
const syntheticDishes=['Cá nướng sả','Bánh cuốn thịt','Súp bí đỏ','Mì xào bò',
  'Cơm gà nướng','Bún chả cá','Gỏi tôm xoài','Cháo nấm']
const write=summary=>writeFileSync(outputFile,JSON.stringify(summary,null,2)+'\n')
function venue(n,modified) {
  const template=profiles[n%profiles.length]
  const [city,lat,lon]=cities[n<dense?0:1+(n-dense)%(cities.length-1)]
  const key=id(n)
  const oldMenu=template.menu??[]
  const additionCount=1+n%5
  const menu=modified?[...oldMenu,...Array.from({length:additionCount},(_,i)=>({
    name:syntheticDishes[(n+i)%syntheticDishes.length]+' vị '+(1+(n+i)%11),
    aliases:[syntheticDishes[(n+1+i)%syntheticDishes.length]+' phần '+(1+n%4)],
  }))]:oldMenu
  const reportSheets=template.reportSheets?.map(s=>({...s,sheet:{...s.sheet,establishment_id:key}}))
  const publication=evidence.get(template.id)
  return {
    organization:org,scope:'establishment:'+key,reportsFr:reportSheets??[],
    dishes:(publication?.offers??[]).map(o=>o.dishId).filter(x=>/^[0-9a-f-]{36}$/i.test(x)),
    evidence:publication?[{...publication,establishmentId:key}]:[],
    venue:{...template,id:key,name:'Restaurant de qualification '+(n+1),placeId:'qualification-'+n,
      address:'Quartier de qualification, '+city+', Việt Nam',zones:[city],
      point:{latitude:lat+((n%83)-41)*.0019,longitude:lon+((n%79)-39)*.0019},
      menu,reportSheets,homeReviewCount:modified?(template.homeReviewCount??0)+1+n%7:template.homeReviewCount},
  }
}

function statistics(values) {
  const sorted=[...values].sort((a,b)=>a-b)
  const q=p=>sorted[Math.max(0,Math.ceil(sorted.length*p)-1)]??null
  const middle=Math.floor(sorted.length/2)
  const median=sorted.length?(sorted[middle]+sorted[Math.floor((sorted.length-1)/2)])/2:null
  return {n:sorted.length,median,p95:q(.95),max:sorted.at(-1)??null}
}
function histogram(items) {
  const count={}
  for(const item of items) count[item]=(count[item]??0)+1
  return count
}

const dict=JSON.stringify(nationalDictionary(source.raw.dishTerms))
const captureSQL=`with payload as (
  select jsonb_agg(case when record ? 'data' then record||jsonb_build_object('material',
    private.helpeat_outing_national_hash(record->'data')) else record end order by ord) data
  from jsonb_array_elements($3::jsonb) with ordinality p(record,ord)
) select private.helpeat_outing_national_capture_page($1,$2,payload.data) value from payload`

async function capture(label,day,preview,from,to) {
  const started=performance.now()
  const snapshot='qualifier-'+label
  const release=await scalar('capture',`select private.helpeat_outing_national_begin($1,
    ($1::date::timestamp at time zone 'Asia/Ho_Chi_Minh')-interval '13 minutes 50 seconds',$2,$3,$4,$5) value`,
  [day,snapshot,population,dict,preview])
  let pages=0,bytes=0
  for(let offset=0;offset<population;offset+=160) {
    const rows=Array.from({length:Math.min(160,population-offset)},(_,i)=>{
      const n=offset+i
      const modified=profiling?(label==='hosted_preview'?n>=changed:n<changed):label!=='initial'
      return JSON.stringify(n>=from&&n<to?{id:id(n),data:venue(n,modified)}:{id:id(n),material:known.get(id(n))})
    })
    let captured=0
    for(const page of splitNationalCaptureRecords(rows,1_500_000)) {
      pages+=1
      bytes+=Buffer.byteLength(page)
      captured+=await scalar('capture',captureSQL,[release,snapshot,page])
    }
    assert.equal(captured,rows.length)
  }
  await run('capture','select private.helpeat_outing_national_seal($1,$2)',[release,snapshot])
  const {rows}=await run('capture',`select venue,material,version is null as pending
    from private.helpeat_outing_national_work where release=$1 and not remove`,[release])
  for(const r of rows) known.set(r.venue,r.material)
  return {release,ms:performance.now()-started,pages,bytes,retained_versions:rows.filter(r=>!r.pending).length,
    pending:rows.filter(r=>r.pending).length,unchanged:population-rows.length}
}

async function compile(stage,interrupt=false) {
  const results=[]
  let abandoned
  const began=performance.now()
  const rpc=pgPreparationRpc(pool('compilation'))
  for(;;) {
    if(interrupt&&results.length===8&&!abandoned) {
      const [lost]=await rpc('claim',{p_release:stage.release,p_limit:1,p_bytes:1_400_000})
      await run('compilation',`update private.helpeat_outing_national_work
        set lease_until=statement_timestamp()-interval '1 second' where release=$1 and venue=$2`,[stage.release,lost.venue])
      assert.equal(await rpc('finish',{p_release:stage.release,p_results:[{venue:lost.venue,lease:lost.lease,output:{}}]}),0)
      abandoned=lost.venue
    }
    const cpu=process.cpuUsage()
    const result=await prepareNationalOutingBatch(rpc,stage.release)
    const used=process.cpuUsage(cpu)
    if(result.claimed===0) break
    assert.equal(result.completed,result.claimed)
    results.push({...result,cpu_ms:(used.user+used.system)/1000,rss_bytes:process.memoryUsage().rss,
      heap_bytes:process.memoryUsage().heapUsed})
    if(results.length%125===0) console.log(JSON.stringify({phase:'preparation',release:stage.release,batches:results.length}))
  }
  const ready=await scalar('consolidation','select private.helpeat_outing_national_ready($1) value',[stage.release])
  assert.equal(ready,true)
  assert.equal(results.reduce((total,row)=>total+row.completed,0),stage.pending)
  if(interrupt) assert.equal(results.reduce((total,row)=>total+row.retries,0),1)
  return {total_ms:performance.now()-began,invocations:results.length+1,interruption_test_rpcs:abandoned?2:0,
    finished_invocations:results.length,completed:stage.pending,abandoned_lease_reassigned:Boolean(abandoned),
    reused_proofs:results.reduce((total,row)=>total+row.reusedProofs,0),
    reused_rankings:results.reduce((total,row)=>total+row.reusedRankings,0),
    compile_ms:statistics(results.map(x=>x.compile_ms)),batch_ms:statistics(results.map(x=>x.ms)),
    cpu_ms:statistics(results.map(x=>x.cpu_ms)),heap_bytes:statistics(results.map(x=>x.heap_bytes)),
    rss_bytes:statistics(results.map(x=>x.rss_bytes)),samples:results}
}

async function publish(day,release) {
  const started=performance.now()
  // Simulate the clock, not the publication transaction.
  await run('consolidation',`update private.helpeat_outing_national_release set ready_at=cutoff+interval '10 minutes'
    where id=$1 and ready_at is not null`,[release])
  const active=await scalar('consolidation',`select private.helpeat_outing_national_activate(
    $1::date::timestamp at time zone 'Asia/Ho_Chi_Minh') value`,[day])
  assert.equal(active,release)
  return performance.now()-started
}

async function readWaves(release,scenario,wish) {
  const expected=await readOne(release,wish,'vi',()=>{})
  assert(expected.ids.length>0)
  const results=[]
  for(const width of (preset==='full'?[1,10,25,50]:[1,4])) {
    const samples=[]
    let peak=process.memoryUsage().rss
    const rssBefore=peak
    const measure=()=>{peak=Math.max(peak,process.memoryUsage().rss)}
    const interval=setInterval(measure,30)
    const batches=Math.max(3,Math.ceil((preset==='full'?30:4)/width))
    try {
      for(let batch=0;batch<batches;batch++) {
        const concurrent=Array.from({length:width},async()=>{
          const started=performance.now()
          try {
            const measured=await readOne(release,wish,'vi',measure)
            assert.deepEqual(measured.ids,expected.ids)
            assert.equal(measured.prompt_digest,expected.prompt_digest)
            delete measured.ids
            delete measured.prompt_digest
            return {ok:true,...measured,total_ms:performance.now()-started}
          } catch(error) {
            return {ok:false,total_ms:performance.now()-started,error:String(error.message).split('\n')[0].slice(0,100)}
          }
        })
        samples.push(...await Promise.all(concurrent))
      }
    } finally {clearInterval(interval)}
    const oks=samples.filter(x=>x.ok)
    const failed=samples.filter(x=>!x.ok)
    const row={scenario,wish,simultaneous:width,attempts:samples.length,failed:failed.length,
      failure_rate:failed.length/samples.length,errors:histogram(failed.map(x=>x.error)),
      total_ms:statistics(oks.map(x=>x.total_ms)),all_total_ms:statistics(samples.map(x=>x.total_ms)),
      sql_ms:statistics(oks.map(x=>x.sql_ms)),bytes:statistics(oks.map(x=>x.bytes)),
      memory_rss_before:rssBefore,memory_rss_peak_sampled:peak,pool_max:16,samples}
    console.log(JSON.stringify({phase:'search',scenario,width,failures:row.failed,median_ms:row.total_ms.median}))
    results.push(row)
  }
  return results
}

async function readOne(release,wish,locale,measure) {
  const received=new Date()
  const search=readSearch({party:2,locale,mode:'zone',zone:'Hồ Chí Minh',origin:null,seen:[],wish,
    moment:'dinner',visitDateTime:'2026-12-21T19:00'},true,true)
  let stats
  const result=await readNationalOutingE('http://127.0.0.1','offline',search,()=>visitClock,
    {pin:release,received},row=>{stats=row},async(url,options)=>{
      const operation=new URL(url).pathname.split('_').at(-1)
      const p=JSON.parse(options.body)
      const value=operation==='index'?await scalar('search',`select public.helpeat_outing_national_index(
        $1,$2,$3,$4,$5,$6,$7,$8,$9) value`,
      [p.p_language,p.p_pin,p.p_started_at,JSON.stringify(p.p_boxes),p.p_zone,p.p_seen,p.p_words,p.p_texts,p.p_discovery])
        :operation==='details'?await scalar('search','select public.helpeat_outing_national_details($1,$2,$3,$4) value',
          [p.p_language,p.p_pin,p.p_ids,JSON.stringify(p.p_guards)])
          :await scalar('search','select public.helpeat_outing_national_check($1,$2,$3) value',
            [p.p_pin,p.p_ids,JSON.stringify(p.p_guards)])
      const response=Response.json(value)
      measure()
      return response
    })
  await result.verify()
  assert.equal(result.publication,release)
  assert(result.prepared.candidates.length<=20)
  const prompt=JSON.stringify(providerRequest(result.prepared,'terra','compact_v1'))
  return {ids:result.prepared.candidates.map(x=>x.card.id),prompt_bytes:Buffer.byteLength(prompt),
    prompt_digest:createHash('sha256').update(prompt).digest('hex'),sql_ms:stats.sql_ms,bytes:stats.bytes}
}

await control.query('create database '+database)
let preserveFixture=false
try {
  await run('setup',sourceFile('tests/fixtures/helpeat-outing-fast-sources.sql')
    .replace(/^create role anon; create role authenticated; create role service_role;\r?\n/m,''))
  await run('setup',`alter table private.restaurant_dishes alter column dish_id type uuid using null::uuid;
    alter table private.restaurant_dishes add column enabled boolean not null default true;`)
  await run('setup',sourceFile('supabase/migrations/20261221120330_helpeat_outing_national_catalogue.sql'))
  await run('setup',`insert into public.establishments(id,organization_id,place_id,active)
    select id,$1,place,true from jsonb_to_recordset($2) j(id uuid,place text)`,
  [org,JSON.stringify(Array.from({length:population},(_,n)=>({id:id(n),place:'qualification-'+n})))])
  const day=await scalar('setup',"select ((now() at time zone 'Asia/Ho_Chi_Minh')::date-1)::text value")
  const today=await scalar('setup',"select (now() at time zone 'Asia/Ho_Chi_Minh')::date::text value")
  if(profiling) {
    const seed=await capture('profile',today,false,0,population)
    const work=await compile(seed)
    await publish(today,seed.release)
    const preview=profiling[1]==='hosted-fixture'?await capture('hosted_preview',today,true,0,224):null
    if(preview) assert.equal(preview.pending,224)
    await run('setup','analyze')
    const manifest={database,port,population,dense,publication:seed.release,cutoff:today,
      ...(preview?{preview:preview.release,preview_pending:preview.pending}:{}),seed_ms:seed.ms+work.total_ms}
    write(manifest)
    preserveFixture=true
    console.log(JSON.stringify(manifest))
  } else {
    const initial=await capture('initial',day,false,0,population)
    const initialWork=await compile(initial)
    const firstPublishMs=await publish(day,initial.release)
    const originalPin=await readOne(initial.release,'','vi',()=>{})
    const preview=await capture('anticipated',today,true,0,early)
    const previewWork=await compile(preview,true)
    assert.equal(previewWork.reused_proofs,0)
    assert.equal(previewWork.reused_rankings,0)
    const beforeClose=await scalar('consolidation','select release value from private.helpeat_outing_national_active')
    assert.equal(beforeClose,initial.release)
    const final=await capture('cutoff',today,false,early,changed)
    const finalWork=await compile(final)
    assert.equal(final.retained_versions,early)
    assert.equal(finalWork.reused_proofs,0)
    assert.equal(finalWork.reused_rankings,0)
    const secondPublishMs=await publish(today,final.release)
    await run('setup','analyze')
    const previousPin=await readOne(initial.release,'','vi',()=>{})
    assert.deepEqual(previousPin.ids,originalPin.ids)
    assert.equal(previousPin.prompt_digest,originalPin.prompt_digest)
    const report={runtime:process.versions.deno?'deno '+process.versions.deno:'node '+process.versions.node,
      population,changed,anticipated:early,urban_venues:dense,profile_count:profiles.length,
      menu_lengths:statistics(profiles.map(p=>p.menu?.length??0)),provider_calls:0,
      initial:{capture:initial,work:initialWork,publish_ms:firstPublishMs},
      preview:{capture:preview,work:previewWork},
      cutoff:{capture:final,work:finalWork,publish_ms:secondPublishMs},
      checks:{stable_until_midnight:true,previous_pin_preserved:true,previous_pin:previousPin.ids.length,
        vi_count:(await readOne(final.release,'','vi',()=>{})).ids.length,
        fr_count:(await readOne(final.release,'','fr',()=>{})).ids.length},
      concurrency:[],
    }
    write(report)
    for(const [scenario,wish] of [['dense_discovery',''],['dense_criteria','Nhà hàng ấm cúng']]) {
      report.concurrency.push(...await readWaves(final.release,scenario,wish))
      write(report)
    }
  }
} finally {
  await Promise.all([...connections.values()].map(connection=>connection.end()))
  if(!preserveFixture) await control.query('drop database if exists '+database)
  await control.end()
}
