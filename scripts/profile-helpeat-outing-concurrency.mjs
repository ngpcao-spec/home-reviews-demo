import assert from 'node:assert/strict'
import {Buffer} from 'node:buffer'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import process from 'node:process'
import {nationalPgDriver} from './helpeat-outing-national.mjs'
import {readNationalOutingE} from '../supabase/functions/_shared/restaurant-light-v12-national-read.ts'
import {providerRequest,readSearch} from '../supabase/functions/_shared/restaurant-light-v12.ts'
import {culinaryWords} from '../supabase/functions/_shared/restaurant-light-v12-v14-menu.ts'

const [manifestFile,outputFile,oldFile,roundsText='3',widthText='50']=process.argv.slice(2)
if(!manifestFile||!outputFile||!oldFile) throw Error('Provide a loopback fixture manifest, output and archived benchmark')
const fixture=JSON.parse(readFileSync(manifestFile,'utf8'))
const rounds=Number(roundsText)
const width=Number(widthText)
const {database,port,publication,cutoff}=fixture
if(!/^helpeat_national_qual_\d+$/.test(database)||port!==60927||
  !/^[0-9a-f-]{36}$/.test(publication)||!/^\d{4}-\d{2}-\d{2}$/.test(cutoff)||
  !Number.isInteger(rounds)||rounds<1||rounds>5||!Number.isInteger(width)||width<2||width>50) {
  throw Error('Unexpected local benchmark fixture or wave settings')
}
const pg=await nationalPgDriver()
const {Pool,types}=pg
const rawJSON={getTypeParser:(oid,format)=>oid===3802||oid===114?String:types.getTypeParser(oid,format)}
const pool=new Pool({host:'127.0.0.1',port,user:'phase1_audit',database,max:16,types:rawJSON,
  application_name:'helpeat_edge_profile'})
const modes=['reference','compact','shared','combined']
const compactWishes=new Set(['nha hang am cung','restaurant chaleureux'])
const local='Hồ Chí Minh'
const visitClock=new Date(cutoff+'T08:44:40Z')
const standard={party:2,locale:'vi',mode:'zone',zone:local,origin:null,seen:[],wish:'Nhà hàng ấm cúng',
  moment:'dinner',visitDateTime:cutoff+'T19:00'}
const stageNames=['pool_wait','sql','sql_roundtrip_other','sql_json_parse','response_encode','response_body',
  'utf8_decode','json_parse','selection','prompt','shared_wait']
const sqlCalls={
  index:'public.helpeat_outing_national_index($1,$2,$3,$4,$5,$6,$7,$8,$9)',
  details:'public.helpeat_outing_national_details($1,$2,$3,$4)',
  check:'public.helpeat_outing_national_check($1,$2,$3)',
}

function observe(metrics,phase,ms) {
  metrics.stages[phase]=(metrics.stages[phase]??0)+ms
}
function stats(values) {
  const sorted=[...values].sort((a,b)=>a-b)
  const middle=Math.floor(sorted.length/2)
  return {n:sorted.length,median:sorted.length?(sorted[middle]+sorted[Math.floor((sorted.length-1)/2)])/2:null,
    p95:sorted[Math.ceil(sorted.length*.95)-1]??null,max:sorted.at(-1)??null}
}
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
function sqlArgs(operation,p) {
  if(operation==='index') return [p.p_language,p.p_pin,p.p_started_at,JSON.stringify(p.p_boxes),p.p_zone,
    p.p_seen,p.p_words,p.p_texts,p.p_discovery]
  if(operation==='details') return [p.p_language,p.p_pin,p.p_ids,JSON.stringify(p.p_guards)]
  return [p.p_pin,p.p_ids,JSON.stringify(p.p_guards)]
}
async function call(operation,p,metrics) {
  const began=performance.now()
  const client=await pool.connect()
  const obtained=performance.now()
  observe(metrics,'pool_wait',obtained-began)
  let response
  try {
    const sql='with started as materialized (select clock_timestamp() at), payload as materialized (select '+
      sqlCalls[operation]+' value,started.at from started) select value,'+
      'extract(epoch from clock_timestamp()-at)*1000 as db_ms from payload'
    const startQuery=performance.now()
    response=(await client.query(sql,sqlArgs(operation,p))).rows[0]
    const db=Number(response.db_ms)
    observe(metrics,'sql',db)
    observe(metrics,'sql_roundtrip_other',Math.max(0,performance.now()-startQuery-db))
    metrics.sql_calls[operation]=(metrics.sql_calls[operation]??0)+1
  } finally {
    client.release()
  }
  if(typeof response.value!=='string') return response.value
  const decoding=performance.now()
  const object=JSON.parse(response.value)
  observe(metrics,'sql_json_parse',performance.now()-decoding)
  metrics.pg_bytes+=Buffer.byteLength(response.value)
  return object
}

// Only a public regional section, without GPS, words or exclusions, can
// share a pending SQL read. Each request gets its own lexical section and
// runs the original details and live guard checks.
async function regional(p,metrics,map) {
  const meta=await call('index',{...p,p_zone:''},metrics)
  if(!meta) return null
  if(!meta.lexicon.zones.some(zone=>culinaryWords(zone)===p.p_zone)) return call('index',p,metrics)
  const shared={p_language:p.p_language,p_pin:meta.publication,p_started_at:null,
    p_boxes:[],p_zone:p.p_zone,p_seen:[],p_words:[],p_texts:[],p_discovery:p.p_discovery}
  const key=JSON.stringify([shared.p_pin,shared.p_language,shared.p_zone,shared.p_discovery])
  let promise=map.get(key)
  const leader=!promise
  if(leader) {
    promise=call('index',shared,metrics)
    map.set(key,promise)
  }
  const begun=performance.now()
  try {
    const publicIndex=await promise
    if(!leader) {
      metrics.public_lookup_reused++
      observe(metrics,'shared_wait',performance.now()-begun)
    }
    if(!publicIndex||publicIndex.publication!==meta.publication||publicIndex.compatibility!==meta.compatibility) {
      throw Error('regional_snapshot_changed')
    }
    // Response.json serializes the shared array before any request consumes it.
    return {...meta,items:publicIndex.items}
  } finally {
    if(leader) map.delete(key)
  }
}

async function readOne(mode,input,map,measure) {
  const metrics={stages:{},sql_calls:{},pg_bytes:0,public_lookup_reused:0}
  const start=performance.now()
  const query=readSearch(input,true,true)
  const prepared=await readNationalOutingE('http://127.0.0.1','offline',query,()=>visitClock,
    {pin:publication,received:new Date()},undefined,async(url,options)=>{
      const operation=new URL(url).pathname.split('_').at(-1)
      const p=JSON.parse(options.body)
      if(operation==='index'&&(mode==='compact'||mode==='combined')&&compactWishes.has(culinaryWords(query.wish))) {
        p.p_discovery=true
      }
      const share=operation==='index'&&(mode==='shared'||mode==='combined')&&!query.origin&&p.p_boxes.length===0&&p.p_zone
      const result=share?await regional(p,metrics,map):await call(operation,p,metrics)
      const began=performance.now()
      const response=Response.json(result)
      observe(metrics,'response_encode',performance.now()-began)
      measure(metrics)
      return response
    },(phase,ms)=>observe(metrics,phase,ms))
  await prepared.verify()
  const begun=performance.now()
  const prompt=providerRequest(prepared.prepared,'terra','compact_v1')
  const encoded=JSON.stringify(prompt)
  observe(metrics,'prompt',performance.now()-begun)
  const total=performance.now()-start
  const candidates=prepared.prepared.candidates
  return {...metrics,total_ms:total,prompt_bytes:Buffer.byteLength(encoded),candidate_count:candidates.length,
    ordered_candidate_ids:candidates.map(c=>c.card.id),
    prepared_matches:hash({ids:candidates.map(c=>[c.card.id,c.group,c.criteriaEvidence,c.input,c.preferredDishes]),prompt})}
}

async function wave(mode,count,reference) {
  const start=performance.now()
  const cpu=process.cpuUsage()
  let rss=process.memoryUsage().rss,loopDelay=0
  let previous=performance.now()
  const update=()=>{rss=Math.max(rss,process.memoryUsage().rss)}
  const timer=setInterval(()=>{
    const now=performance.now()
    loopDelay=Math.max(loopDelay,now-previous-30)
    previous=now
    update()
  },30)
  const layout=new Map()
  try {
    const samples=await Promise.all(Array.from({length:count},async()=>{
      const began=performance.now()
      try {
        const result=await readOne(mode,standard,layout,update)
        const equivalent=result.prepared_matches===reference
        delete result.prepared_matches
        delete result.ordered_candidate_ids
        return {...result,equivalent,ok:true}
      } catch(error) { return {ok:false,equivalent:false,error:String(error.message).slice(0,120),total_ms:performance.now()-began} }
    }))
    const used=process.cpuUsage(cpu)
    update()
    return {count,rss_peak_bytes:rss,cpu_ms:(used.user+used.system)/1000,event_loop_peak_delay_ms:loopDelay,
      wall_ms:performance.now()-start,samples}
  } finally {clearInterval(timer)}
}

function summarize(mode,batches) {
  const samples=batches.flatMap(b=>b.samples)
  const ok=samples.filter(x=>x.ok)
  const sorted=[...ok].sort((a,b)=>a.total_ms-b.total_ms)
  const point=sorted[Math.ceil(sorted.length*.95)-1]
  return {mode,attempts:samples.length,failed:samples.length-ok.length,
    mismatches:ok.filter(x=>!x.equivalent).length,wall_ms:stats(ok.map(x=>x.total_ms)),
    all_wall_ms:stats(samples.map(x=>x.total_ms)),
    pg_bytes_total:ok.reduce((n,x)=>n+x.pg_bytes,0),rss_peak_bytes:Math.max(...batches.map(b=>b.rss_peak_bytes)),
    cpu_ms_total:batches.reduce((n,b)=>n+b.cpu_ms,0),shared_joins:ok.reduce((n,x)=>n+x.public_lookup_reused,0),
    p95_actual_request:point?{...point,other_ms:point.total_ms-Object.values(point.stages).reduce((a,b)=>a+b,0)}:null,
    phases:Object.fromEntries(stageNames.map(name=>[name,stats(ok.map(x=>x.stages[name]??0))])),batches}
}

async function checkPrivateCases(reference) {
  const excluded=reference.ordered_candidate_ids[0]
  const pending=new Map()
  const cases=[
    ['unexcluded',standard],
    ['explicit exclusion',{...standard,seen:[excluded]}],
    ['different party and intent',{...standard,party:4,wish:'Hải sản'}],
    ['French public area',{...standard,locale:'fr',wish:'Restaurant chaleureux'}],
    ['GPS stays separate',{...standard,mode:'gps',zone:'',origin:{latitude:10.78,longitude:106.69}}],
  ]
  return Promise.all(cases.map(async([caseName,input])=>{
    const baseline=await readOne('reference',input,new Map(),()=>{})
    const study=await readOne('combined',input,pending,()=>{})
    const equivalent=baseline.prepared_matches===study.prepared_matches
    if(caseName==='GPS stays separate') assert.equal(study.sql_calls.index,1)
    if(caseName==='explicit exclusion') assert(!study.ordered_candidate_ids.includes(excluded))
    return {case:caseName,equivalent,candidate_count:baseline.candidate_count,
      shares_regional_read:study.public_lookup_reused>0,matches_unexcluded:reference.prepared_matches===study.prepared_matches}
  }))
}

try {
  const old=JSON.parse(readFileSync(oldFile,'utf8')).concurrency.find(item=>item.scenario==='dense_criteria'&&item.simultaneous===50)
  assert(old)
  const archived=[...old.samples.filter(x=>x.ok)].sort((a,b)=>a.total_ms-b.total_ms)[Math.ceil(old.attempts*.95)-1]
  const reference=await readOne('reference',standard,new Map(),()=>{})
  assert(reference.candidate_count>0)
  const archivePoint={latency_ms:archived.total_ms,sql_ms:archived.sql_ms,bytes:archived.bytes,
    remaining_ms:archived.total_ms-archived.sql_ms,memory_rss_peak:old.memory_rss_peak_sampled,attempts:old.attempts}
  const privateCases=await checkPrivateCases(reference)
  const results=new Map(modes.map(mode=>[mode,[]]))
  const single=[]
  const write=()=>writeFileSync(outputFile,JSON.stringify({runtime:process.versions.deno?'deno '+process.versions.deno:'node '+process.versions.node,
    population:fixture.population,dense:fixture.dense,rounds,width,pool_size:16,archive:archivePoint,
    private_case_checks:privateCases,single_reference:single.length?summarize('reference',single):null,
    results:[...results].filter(([,b])=>b.length).map(([mode,b])=>summarize(mode,b)),providers_called:0},null,2)+'\n')
  for(let i=0;i<8;i++) single.push(await wave('reference',1,reference.prepared_matches))
  write()
  for(let round=0;round<rounds;round++) {
    for(let offset=0;offset<modes.length;offset++) {
      const mode=modes[(round+offset)%modes.length]
      const batch=await wave(mode,width,reference.prepared_matches)
      results.get(mode).push(batch)
      console.log(JSON.stringify({mode,round:round+1,width,wall_ms:batch.wall_ms}))
      write()
    }
  }
} finally {
  await pool.end()
}
