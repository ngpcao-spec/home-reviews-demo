import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {appendFile,readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {gunzipSync} from 'node:zlib'
import {packRegionalFragment} from '../supabase/functions/_shared/restaurant-light-v12-fragment-build.ts'
import {prepareNationalOutingBatch} from '../supabase/functions/_shared/restaurant-light-v12-national.ts'

const [output,pgEntry,sourceFile,database='helpeat_nightly_qual',requested='50,500,4000,import']=process.argv.slice(2)
assert(output&&pgEntry&&sourceFile&&/^helpeat_nightly_(qual|scale)(?:_\d+)?$/.test(database))
const volumes=new Set(requested.split(','))
const {default:pg}=await import(pathToFileURL(pgEntry).href)
const connection={host:'127.0.0.1',port:60927,user:'phase1_audit',database,
  application_name:'Helpeat nightly local qualification',statement_timeout:60000}
const client=new pg.Client(connection)
const writer=new pg.Client(connection)
await Promise.all([client.connect(),writer.connect()])
const {raw,evidence}=JSON.parse(await readFile(sourceFile,'utf8'))
const sourceByVenue=new Map(raw.restaurants.map(venue=>[venue.id,venue]))
const proofsByVenue=Map.groupBy(evidence,proof=>proof.establishmentId)
const ms=(start)=>Number((performance.now()-start).toFixed(2))
const uid=(n)=>'b1c98d9b-94c8-44db-8502-'+n.toString(16).padStart(12,'0')
const hash=(value)=>createHash('sha256').update(value).digest('hex')
const at=(day,time='00:10:00')=>`2026-12-${day}T${time}+07:00`
const rpcSql={
  claim:'select public.helpeat_outing_national_claim($1,$2,$3) value',
  proofs:'select public.helpeat_outing_national_proofs($1) value',
  finish:'select public.helpeat_outing_national_finish($1,$2) value',
}
const value=async(sql,args=[])=> (await client.query(sql,args)).rows[0]?.value
const tick=(time)=>value('select helpeat_nightly.tick($1) value',[time])
const active=()=>value('select release value from private.helpeat_outing_national_active')
const lease=(release,time)=>value('select helpeat_nightly.lease_fragment($1,$2) value',[release,time])
const freeze=(time)=>value('select helpeat_nightly.freeze($1) value',[time])
const publish=(release,time)=>value('select helpeat_nightly.publish($1,$2) value',[release,time])
const releaseCount=(release)=>value('select expected value from private.helpeat_outing_national_release where id=$1',[release])
const versionMaterial=(release,venue)=>value(`select v.material value from private.helpeat_outing_national_release r
  join private.helpeat_outing_national_member m on m.first_generation<=r.generation
    and (m.last_generation is null or m.last_generation>r.generation)
  join private.helpeat_outing_national_version v on v.id=m.version where r.id=$1 and m.venue=$2`,[release,venue])

const archived=(venue)=>{
  const row=sourceByVenue.get(venue)??raw.restaurants[0]
  return {venue:{...row,id:venue},organization:uid(2),scope:'establishment:'+venue,
    dishes:[],reportsFr:row.reportSheets??[],evidence:(proofsByVenue.get(row.id)??[]).map(proof=>({...proof,establishmentId:venue}))}
}

function synthetic(rows,offset,generation){
  const cities=[[12.24,109.19],[21.03,105.84],[10.77,106.69],[16.06,108.22]]
  return rows.map((id,index)=>{
    const sample=raw.restaurants[(index+offset)%raw.restaurants.length]
    const origin=archived(sample.id)
    const city=cities[(index+offset)%cities.length]
    const point={latitude:city[0]+(index%61)/1200,longitude:city[1]+(index%43)/1200}
    return {...origin,scope:'establishment:'+id,
      venue:{...origin.venue,id,placeId:'night-fixture-'+id,point,name:`${sample.name} — ${generation}-${index+offset}`},
      evidence:origin.evidence.map(proof=>({...proof,establishmentId:id}))}
  })
}

async function capture(documents,connection=client){
  const start=performance.now()
  for(let i=0;i<documents.length;i+=32){
    const page=documents.slice(i,i+32)
    const ids=page.map(row=>row.venue.id)
    await connection.query('begin')
    try {
      await connection.query('select helpeat_nightly.mark(id,1) from unnest($1::uuid[]) id',[ids])
      const {rows:[{count}]}=await connection.query(`with selected as materialized (
        select id,body from jsonb_to_recordset($1::jsonb) a(id uuid,body jsonb)
      ), marks as materialized (
        select d.venue,array_agg(d.stamp) stamps from selected s join helpeat_nightly.dirty d on d.venue=s.id group by d.venue
      ) select count(*)::int from (select helpeat_nightly.record_source(s.id,m.stamps,s.body) saved
        from selected s join marks m on m.venue=s.id) x where saved`,
      [JSON.stringify(page.map(body=>({id:body.venue.id,body})))])
      assert.equal(count,page.length)
      await connection.query('commit')
    } catch(error){await connection.query('rollback');throw error}
  }
  return ms(start)
}

async function work(release,limit=8){
  return await prepareNationalOutingBatch((name,args)=>value(rpcSql[name],Object.entries(args).map(([key,arg])=>
    key==='p_results'?JSON.stringify(arg):arg)),release,{limit})
}

const add=(result,counters)=>{for(const [key,n] of Object.entries(result)) counters[key]=(counters[key]??0)+n}
const stat=async()=> (await client.query(`select pg_current_wal_insert_lsn() wal,x.temp_bytes,x.temp_files,x.blks_read,x.blks_hit,
  pg_database_size(current_database()) bytes from pg_stat_database x where x.datname=current_database()`)).rows[0]
const memory=()=>process.memoryUsage()
const high=(a,b)=>Object.fromEntries(Object.keys(a).map(key=>[key,Math.max(a[key],b[key])]))
const storage=async()=>Number(await value(`select coalesce(sum((metadata->>'size')::bigint),0) value
  from storage.objects where bucket_id='helpeat-test-regional-v2'`))
const observe=async(before)=>{
  const after=await stat()
  return {wal_bytes:Number(await value('select pg_wal_lsn_diff($1,$2) value',[after.wal,before.wal])),
    local_temp_bytes:Number(after.temp_bytes)-Number(before.temp_bytes),local_temp_files:Number(after.temp_files)-Number(before.temp_files),
    local_shared_blocks_read:Number(after.blks_read)-Number(before.blks_read),local_shared_blocks_hit:Number(after.blks_hit)-Number(before.blks_hit),
    local_db_growth_bytes:Number(after.bytes)-Number(before.bytes)}
}

async function waitVenue(release,time,counters,stopAfter=Infinity){
  let calls=0
  for(;calls<stopAfter;calls++){
    const result=await work(release)
    if(!result.claimed) break
    assert.equal(result.claimed,result.completed)
    add(result,counters)
    counters.invocations=(counters.invocations??0)+1
    counters.max_compile_ms=Math.max(counters.max_compile_ms??0,result.compile_ms)
  }
  return calls
}

async function finishFragments(release,time){
  const counts={invocations:0,objects_built:0,bytes_written:0,compress_ms:0,max_compress_ms:0,
    compressed_established:0,source_transfer_bytes:0,metadata_pages:0}
  const plan=await value('select helpeat_nightly.plan_fragments($1,$2) value',[release,time])
  const p=await lease(release,time)
  if(p){
    assert.equal(await lease('00000000-0000-0000-0000-000000000000',time),null)
    assert.equal(await value('select helpeat_nightly.finish_fragment($1,$2,$3,$4,$5) value',
      [release,p.id,p.lease,'[]',time.replace('00:10','00:15')]),false)
  }
  const retryAt=time.replace('00:10','00:15')
  for(let turn=0;turn<15_000;turn++){
    const todo=await value('select pending_fragments value from helpeat_nightly.plan where release=$1',[release])
    if(!todo) break
    const part=await lease(release,p?retryAt:time)
    counts.invocations++
    if(!part) continue
    counts.source_transfer_bytes+=Buffer.byteLength(JSON.stringify(part))
    const assets=[],queue=[part.rows]
    while(queue.length){
      const rows=queue.pop()
      const started=performance.now()
      const result=packRegionalFragment(part.kind,rows,true)
      const compressMs=ms(started)
      counts.compress_ms+=compressMs
      counts.max_compress_ms=Math.max(counts.max_compress_ms,compressMs)
      if(!result){
        assert(rows.length>1)
        const mid=Math.ceil(rows.length/2)
        queue.push(rows.slice(mid),rows.slice(0,mid))
        continue
      }
      const {asset,packed}=result
      assert.equal(hash(packed),asset.sha)
      assert.equal(gunzipSync(packed).length,asset.jsonBytes)
      const insert=await client.query(`insert into storage.objects(bucket_id,name,metadata)
        values('helpeat-test-regional-v2',$1,jsonb_build_object('size',$2::int)) on conflict do nothing`,
      ['v2/'+asset.sha+'.gz',asset.gzipBytes])
      counts.objects_built++
      counts.bytes_written+=insert.rowCount*asset.gzipBytes
      counts.compressed_established+=asset.gzipBytes
      assets.push({sha:asset.sha,expanded:asset.jsonBytes,compressed:asset.gzipBytes,ids:rows.map(([venue])=>venue)})
    }
    assert(await value('select helpeat_nightly.finish_fragment($1,$2,$3,$4,$5) value',
      [release,part.id,part.lease,JSON.stringify(assets),p?retryAt:time]))
  }
  assert.equal(await value('select pending_fragments value from helpeat_nightly.plan where release=$1',[release]),0)
  for(;;){
    const n=await value('select helpeat_nightly.seal_routes($1,$2,1000) value',[release,retryAt])
    if(!n) break
    counts.metadata_pages++
  }
  assert.equal(await value('select ready value from helpeat_regional_storage.releases where publication=$1',[release]),true)
  const reused=await value(`with assets as (select distinct unnest(array[index_sha,discovery_sha,detail_sha]) sha
    from helpeat_regional_storage.entries where publication=$1), previous as (
    select distinct unnest(array[index_sha,discovery_sha,detail_sha]) sha from helpeat_regional_storage.entries
    where publication=(select base from private.helpeat_outing_national_release where id=$1))
    select count(*)::int value from assets join previous using(sha)`,[release])
  return {...counts,initial_tasks:plan,distinct_objects_reused:reused,fragment_lease_retry:Boolean(p)}
}

async function rehearsal({name,day,docs,interrupt=false,inject=false}){
  const before=await stat(),initialBytes=await storage(),old=await active(),start=performance.now(),cpu=process.cpuUsage()
  const memoryBefore=memory()
  const captureMs=await capture(docs)
  const time=at(day)
  const frozen=await freeze(time)
  assert(frozen)
  const counters={}
  assert.equal(await publish(frozen,time),null)
  assert.equal(await active(),old)
  const compileStart=performance.now()
  if(interrupt){
    const claimed=await value(rpcSql.claim,[frozen,8,1_400_000])
    assert(claimed.length)
    await client.query(`update private.helpeat_outing_national_work set lease_until=statement_timestamp()-interval '1 second'
      where release=$1 and lease=$2`,[frozen,claimed[0].lease])
    await waitVenue(frozen,time,counters,2)
    assert.equal(await tick(at(day,'06:00:00')),'daylight')
    assert.equal(await freeze(at(day,'06:00:00')),null)
    assert.equal(await active(),old)
    if(inject){
      const sameVenue=structuredClone(docs[0])
      sameVenue.venue.name+=' — après clôture'
      await capture([sameVenue],writer)
      assert.equal(await value('select count(*)::int value from helpeat_nightly.pending where venue=$1',[sameVenue.venue.id]),1)
    }
    assert.equal(await freeze(at(day+1)),frozen)
  }
  await waitVenue(frozen,interrupt?at(day+1):time,counters)
  await value('select private.helpeat_outing_national_ready($1) value',[frozen])
  const compileMs=ms(compileStart)
  const actualTime=interrupt?at(day+1):time
  const consolidateStart=performance.now()
  const fragments=await finishFragments(frozen,actualTime)
  const entries=await client.query('select language,count(*)::int count from helpeat_regional_storage.entries where publication=$1 group by language order by language',[frozen])
  const expected=await releaseCount(frozen)
  assert.deepEqual(entries.rows,[{language:'fr',count:expected},{language:'vi',count:expected}])
  assert.equal(await active(),old)
  const digest=await value('select detail_sha value from helpeat_regional_storage.entries where publication=$1 and language=\'vi\' limit 1',[frozen])
  await client.query('begin')
  try {
    await client.query("delete from storage.objects where bucket_id='helpeat-test-regional-v2' and name=$1",['v2/'+digest+'.gz'])
    assert.equal(await publish(frozen,actualTime),null)
    assert.equal(await active(),old)
  } finally {await client.query('rollback')}
  assert.equal(await publish(frozen,actualTime),frozen)
  assert.equal(await publish(frozen,actualTime),null)
  assert.equal(await active(),frozen)
  assert.equal(await value('select (private.helpeat_outing_national_generation($1,$2)).id value',[old,actualTime]),old)
  const expectedMaterial=await value('select private.helpeat_outing_national_hash($1::jsonb) value',[JSON.stringify(docs[0])])
  assert.equal(await versionMaterial(frozen,docs[0].venue.id),expectedMaterial)
  if(inject) assert.equal(await tick(actualTime),'cycle_published')
  const processCpu=process.cpuUsage(cpu)
  await client.query('select pg_stat_force_next_flush()')
  return {name,volumes:{before:await releaseCount(old),after:expected,changed:docs.length},publications:1,
    capture_ms:captureMs,compile_ms_local:compileMs,storage_and_publication_ms:ms(consolidateStart),total_ms:ms(start),
    ...fragments,workers:counters,lease_recovered_in_next_night:interrupt,source_after_cutoff_preserved:inject,
    local_node_cpu_ms:(processCpu.user+processCpu.system)/1000,sampled_memory:high(memoryBefore,memory()),
    storage_delta_bytes:(await storage())-initialBytes,...await observe(before)}
}

const results=[]
const log=async(result)=>{results.push(result);console.log(JSON.stringify(result));await appendFile(output+'.ndjson',JSON.stringify(result)+'\n')}
try {
  const baseline=await active()
  assert(baseline)
  await client.query(`insert into helpeat_nightly.settings(bucket,endpoint,secret_name,fingerprint,dictionary,enabled,source_ready)
    select 'helpeat-test-regional-v2','https://jyymmmbzfdxyhocucarv.supabase.co/functions/v1/helpeat-outing-night-worker',
      'local-fixture',repeat('a',64),dictionary,true,true from private.helpeat_outing_national_release where id=$1`,[baseline])
  assert.equal(await tick(at(26,'06:00:00')),'daylight')
  assert.equal(await tick(at(26)),'empty')
  assert.equal(await value('select count(*)::int value from net.night_requests'),0)
  const ids=(await client.query('select venue from private.helpeat_outing_national_member where last_generation is null order by venue')).rows.map(row=>row.venue)
  if(volumes.has('50')){
    await log(await rehearsal({name:'50 modifications',day:26,docs:synthetic(ids.slice(0,50),0,1),interrupt:true,inject:true}))
    const nextDay=at(28)
    const afterCut=await freeze(nextDay)
    assert(afterCut)
    assert.equal(await value('select count(*)::int value from private.helpeat_outing_national_work where release=$1',[afterCut]),1)
    await waitVenue(afterCut,nextDay,{})
    await value('select private.helpeat_outing_national_ready($1) value',[afterCut])
    const extra=await finishFragments(afterCut,nextDay)
    assert.equal(await publish(afterCut,nextDay),afterCut)
    const row=synthetic(ids.slice(0,1),0,1)[0]
    row.venue.name+=' — après clôture'
    await capture([row])
    assert.equal(await freeze(at(29)),null)
    assert.equal(await tick(at(29)),'empty')
    await log({name:'changement post-clôture puis événement sans effet',after_cut_published:1,noop_publications:0,
      shutdown_outside_window:true,pinned_session:true,missing_object_kept_previous:true, ...extra})
  }
  if(volumes.has('500')){
    await log(await rehearsal({name:'500 modifications',day:29,docs:synthetic(ids.slice(0,500),50,2)}))
  }
  if(volumes.has('4000')){
    const newIds=Array.from({length:4000},(_,i)=>uid(100_000+i))
    await log(await rehearsal({name:'import massif de 4 000 nouveaux établissements',day:30,docs:synthetic(newIds,1000,1)}))
    await log(await rehearsal({name:'4 000 modifications matérielles',day:31,docs:synthetic(newIds,1000,2)}))
  }
  if(volumes.has('import')){
    const concurrent=at(31,'02:10:00')
    const id=uid(200_000)
    const a=archived(id), b=structuredClone(a)
    b.venue.name+=' — import B'
    await capture([a])
    await writer.query('begin')
    try {
      await writer.query('select helpeat_nightly.mark($1,4)',[id])
      await capture([b])
      await writer.query('commit')
    } catch(error){await writer.query('rollback');throw error}
    assert.equal(await value('select count(*)::int value from helpeat_nightly.dirty where venue=$1',[id]),1)
    assert.equal(await freeze(concurrent),null)
    await log({name:'imports simultanés',deduplicated_pending_per_venue:true,later_commit_not_lost:true})
  }
  await writeFile(output,JSON.stringify({environment:'offline-local-postgresql',night_clock:'simulated',results},null,2)+'\n')
} finally {
  await Promise.all([client.end(),writer.end()])
}
