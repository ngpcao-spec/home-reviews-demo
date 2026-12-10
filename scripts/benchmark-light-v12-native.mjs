import assert from 'node:assert/strict'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, openSync, closeSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const [snapshotPath,baselinePath,dailyMigration,pgBin,pgModule,restExe,denoExe,outputPath,mode]=process.argv.slice(2)
if (!outputPath) throw Error('Usage: node scripts/benchmark-light-v12-native.mjs <snapshot> <baseline SQL> <daily migration> <PostgreSQL bin> <pg package> <PostgREST> <Deno> <report JSON> [common|rollout]')
const testRollout=mode==='rollout'
const compareCommon=mode==='common'||testRollout
const liveBuilders=testRollout&&process.env.HELPEAT_BENCH_LIVE_BUILDERS
  ? JSON.parse(readFileSync(process.env.HELPEAT_BENCH_LIVE_BUILDERS,'utf8')) : null
const exactDefinition=signature=>liveBuilders.find(row=>row.signature===signature).definition
const require=createRequire(import.meta.url)
const {Pool}=require(resolve(pgModule))
const load=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const source=JSON.parse(readFileSync(snapshotPath,'utf8').replace(/^\uFEFF/,'')).rows[0]
const benchmark=JSON.parse(load('../docs/light-v12-v14/projection-c.json'))
const criteria=JSON.parse(load('../docs/light-v12-v14/adaptatif.json')).criteria
const cases=JSON.parse(load('../docs/light-v12-v14/campagne-terra-medium-abc.json')).results.filter(r=>r.variant==='C')
let visit=new Date(cases[0].moment+'+07:00')
while (+visit<Date.now()+60_000) visit=new Date(+visit+7*86_400_000)
const visitLocal=new Date(+visit+7*3_600_000).toISOString().slice(0,16)
const sha256=data=>createHash('sha256').update(data).digest('hex')
assert.equal(sha256(readFileSync(snapshotPath)),benchmark.snapshot.sha256)
const tmp=mkdtempSync(join(tmpdir(),'helpeat-v12-isolated-'))
const files=name=>join(tmp,name)
const bin=name=>join(resolve(pgBin),name+(process.platform==='win32'?'.exe':''))
const runtimeEnv={...process.env,PATH:resolve(pgBin)+(process.platform==='win32'?';':':')+process.env.PATH}
const address='127.0.0.1'
const user='aaaaaaaa-0000-4000-8000-000000000001'
const secret=randomBytes(32).toString('hex')
const jwt=(role,sub)=> {
  const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url')
  const value=encode({alg:'HS256',typ:'JWT'})+'.'+encode({role,sub,app_metadata:{provider:'google'},exp:Math.floor(Date.now()/1000)+3600})
  return value+'.'+createHmac('sha256',secret).update(value).digest('base64url')
}
const service=jwt('service_role')
const anon=jwt('anon')
const token=jwt('authenticated',user)
const localPath=new URL('./bench-light-v12-native-edge.ts',import.meta.url)
const run=(program,args)=>execFileSync(program,args,{windowsHide:true,env:runtimeEnv,encoding:'utf8',stdio:['ignore','pipe','pipe']})
const control=args=>execFileSync(bin('pg_ctl'),args,{windowsHide:true,env:runtimeEnv,stdio:'ignore'})
const child=(program,args,env,name)=>{
  const fd=openSync(files(name+'.log'),'w')
  try {
    return spawn(resolve(program),args,{env:{...runtimeEnv,...env},windowsHide:true,stdio:['ignore',fd,fd]})
  } finally { closeSync(fd) }
}
const port=()=>new Promise((accept,reject)=>{
  const server=createServer().once('error',reject).listen(0,address,()=>{
    const value=server.address().port
    server.close(error=>error?reject(error):accept(value))
  })
})
const [pgPort,restPort,edgePort]=await Promise.all([port(),port(),port()])
const pg=new Pool({host:address,port:pgPort,user:'postgres',database:'postgres',max:20})
const url=(port,path='')=>`http://${address}:${port}${path}`
const clock=(start)=>performance.now()-start
const round=n=>Number(n.toFixed(3))
const stats=values=>{
  if (!values.length) return {count:0}
  const ordered=[...values].sort((a,b)=>a-b)
  return {count:values.length,mean:round(values.reduce((a,b)=>a+b,0)/values.length),
    median:round(ordered[Math.floor(values.length/2)]),min:round(ordered[0]),max:round(ordered.at(-1))}
}
const first=async (sql,args=[])=>(await pg.query(sql,args)).rows[0]
const refreshOuting=async()=>Number((await first('select private.helpeat_outing_refresh() n')).n)
const refreshDaily=async()=>Number((await first('select private.helpeat_refresh_catalog_projection() n')).n)
const timed=async fn=>{const start=performance.now();const value=await fn();return {ms:round(clock(start)),value}}
const ready=async (process,where)=>{
  for(let i=0;i<80;i++){
    if(process.exitCode!==null) throw Error(`Local service exited: ${where} (${tmp})`)
    try { if ((await fetch(where)).ok) return } catch { /* process starting */ }
    await delay(250)
  }
  throw Error(`Local service did not start: ${where} (${tmp})`)
}
const dailyPath='/rpc/helpeat_catalog'
const dailyRequest=async()=> {
  const r=await fetch(url(restPort,dailyPath),{method:'POST',headers:{authorization:`Bearer ${token}`,
    'content-type':'application/json'},body:'{}'})
  assert.equal(r.status,200)
  return r.json()
}
const state=async()=>await first(`select
  (select count(*)::int from private.helpeat_outing_changes) outing_queue,
  (select count(*)::int from private.helpeat_catalog_changes) daily_queue,
  (select revision from private.helpeat_outing_state) outing_revision,
  private.helpeat_catalog_revision() daily_revision`)
const checkState=async()=> {
  const r=await first(`select p.projected,p.catalogue::jsonb=public.restaurant_light_v12_helpeat_source('vi') equal,
    private.helpeat_projected_catalog()=private.helpeat_build_catalog_projection(null) daily_equal
    from public.restaurant_light_v12_test_projected_source('vi') p`)
  assert.deepEqual(r,{projected:true,equal:true,daily_equal:true})
}
const edgeRequest=async (side,scenario=cases[0])=>{
  const start=performance.now()
  const r=await fetch(url(edgePort,'/'+side),{method:'POST',headers:{authorization:`Bearer ${token}`,
    'content-type':'application/json'},body:JSON.stringify({...criteria,moment:'custom',dateTime:visitLocal,
    client:'helpeat',wish:scenario.wish,party:scenario.party})})
  assert.equal(r.status,200,r.ok?undefined:await r.text())
  const data=await r.arrayBuffer()
  const wall=round(clock(start))
  const [rpc]=JSON.parse(r.headers.get('x-helpeat-bench-rpc'))
  assert.ok(rpc)
  const payload=JSON.parse(Buffer.from(data))
  assert.equal(payload.source,'presel')
  assert.match(r.headers.get('x-helpeat-cache-version'),/menu-v14-c-2/)
  return {ms:wall,rpc_ms:round(rpc.ms),rpc_bytes:rpc.bytes,api_body_bytes:data.byteLength,
    cache_version:r.headers.get('x-helpeat-cache-version'),
    projected:rpc.projected??null,digest:sha256(JSON.stringify(payload))}
}

async function triggerMode(enabled){
  await pg.query(`do $$declare r record;begin for r in
    select tgrelid::regclass rel,tgname from pg_trigger where tgname like 'helpeat_outing_%' and not tgisinternal
    loop execute format('alter table %s %s trigger %I',r.rel,'${enabled?'enable':'disable'}',r.tgname);end loop;end$$`)
}

const importSql=`insert into public.reviews(establishment_id,organization_id,rating,note,external_review_id)
  select e.id,e.organization_id,1+(i%5),'Banc d''essai',$2||'-'||i
  from public.establishments e cross join generate_series(1,$3) i where e.id=$1
  on conflict(establishment_id,external_review_id) do nothing`
async function imports(cohort,tag,pools){
  const begin=performance.now()
  const batches=await Promise.all(pools.map(async (client,index)=>{
    const result=[]
    for(let batch=0;batch<3;batch++){
      const id=cohort[(index+batch)%cohort.length]
      const start=clock(begin)
      await client.query('begin')
      try {
        const {rowCount}=await client.query(importSql,[id,`bench-${tag}-${index}-${batch}`,150])
        await client.query(`update public.restaurant_recommendation_sheets set stale=true,stale_reason='CORPUS_CHANGED'
          where establishment_id=$1 and not stale`,[id])
        await client.query(`update public.current_report_publications set stale=true,stale_reason='CORPUS_CHANGED'
          where establishment_id=$1 and not stale`,[id])
        await client.query('commit')
        result.push({start_ms:round(start),end_ms:round(clock(begin)),rows:rowCount})
      } catch(error) { await client.query('rollback'); throw error }
    }
    return result
  }))
  const all=batches.flat()
  const parallelAt = all.map(transaction=>all.filter(r=>r.start_ms<=transaction.start_ms && transaction.start_ms<r.end_ms).length)
  return {wall_ms:round(clock(begin)),max_in_flight:Math.max(...parallelAt),
    rows:all.reduce((n,r)=>n+r.rows,0),batch_ms:stats(all.map(r=>r.end_ms-r.start_ms))}
}

// Use cumulative CPU for the native database process tree, excluding other apps.
const getCpu=()=>{
  if(process.platform!=='win32') return null
  const root=Number(readFileSync(files('data/postmaster.pid'),'utf8').split(/\r?\n/)[0])
  const command=`$parent=${root}; $ids=@($parent)+@(Get-CimInstance Win32_Process -Filter "Name='postgres.exe'" | Where-Object ParentProcessId -eq $parent | Select-Object -ExpandProperty ProcessId); $p=Get-Process -Id $ids -ErrorAction SilentlyContinue; $p | Select-Object Id,CPU | ConvertTo-Json -Compress`
  const data=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-Command',command],{windowsHide:true,encoding:'utf8'}))
  return new Map([data].flat().map(p=>[p.Id,p.CPU]))
}
const cpuBetween=(older,newer,wall)=>{
  if(!older||!newer)return null
  const cpuMs=1000*[...newer].reduce((n,[pid,cpu])=>n+Math.max(0,cpu-(older.get(pid)??0)),0)
  const exited=[...older.keys()].filter(pid=>!newer.has(pid)).length
  return {cpu_ms:round(cpuMs),percent_one_core:round(100*cpuMs/wall),exited_processes:exited}
}

let rest,edge,started=false
try {
  run(bin('initdb'),['-D',files('data'),'-U','postgres','-A','trust','--no-locale','-E','UTF8'])
  control(['-D',files('data'),'-l',files('postgres.log'),'-o',
    `-h ${address} -p ${pgPort} -c timezone=UTC -c shared_buffers=128MB -c work_mem=4MB${compareCommon?' -c track_functions=all':''}`,'-w','start'])
  started=true
  const [schema,seed]=load('./sql/helpeat-outing-projection-fixture.sql').split('-- Load the snapshot into the two staging tables here.')
  await pg.query(schema)
  await pg.query('insert into public.outing_fixture select * from jsonb_array_elements($1)',[JSON.stringify(source.catalogue.restaurants)])
  await pg.query('insert into public.outing_fixture_terms select * from jsonb_array_elements($1)',[JSON.stringify(source.catalogue.dishTerms)])
  await pg.query(seed)
  await pg.query(readFileSync(baselinePath,'utf8'))
  await pg.query(load('./sql/helpeat-outing-native-fixture.sql'))
  if(compareCommon)await pg.query(load('./sql/helpeat-common-catalog-fixture.sql'))
  const zoneMigration=readFileSync(join(dirname(dailyMigration),'20261128080836_helpeat_resolve_zone_from_saved_address.sql'),'utf8')
  const zoneFunction=zoneMigration.match(/create function private\.helpeat_zone_from_saved_address[\s\S]+?\$function\$;/)?.[0]
  assert.ok(zoneFunction)
  await pg.query(zoneFunction)
  await pg.query(readFileSync(dailyMigration,'utf8'))
  let repairChecks
  if(liveBuilders){
    for(const signature of ['private.helpeat_v14_offer_facts(text)','private.helpeat_build_catalog_projection(uuid[])']){
      await pg.query(exactDefinition(signature))
    }
    await pg.query(load('./sql/helpeat-common-repair-fixture.sql'))
  }
  if(!testRollout)await pg.query(load('./sql/helpeat-outing-projection.sql'))

  const dailyCpuStart=getCpu()
  const fullDaily=await timed(()=>first('select private.helpeat_set_catalog_projection(true) value'))
  const dailyCpu=cpuBetween(dailyCpuStart,getCpu(),fullDaily.ms)
  const outingCpuStart=getCpu()
  const fullOuting=testRollout?null:await timed(refreshOuting)
  const outingCpu=fullOuting?cpuBetween(outingCpuStart,getCpu(),fullOuting.ms):null
  if(!testRollout){
    await checkState()
    const fr=await first(`select p.catalogue::jsonb=public.restaurant_light_v12_helpeat_source('fr') equal
      from public.restaurant_light_v12_test_projected_source('fr') p`)
    assert.equal(fr.equal,true)
  }
  const initial=testRollout?null:await state()
  const outingCount=testRollout?"jsonb_array_length(public.restaurant_light_v12_helpeat_source('vi')->'restaurants')":
    '(select count(*)::int from private.helpeat_outing_rows)'
  const counts=await first(`select
    ${outingCount} outing,
    (select count(*)::int from private.helpeat_catalog_projection) daily,
    (select count(*)::int from public.reviews) reviews`)
  assert.equal(counts.outing,103)
  assert.ok(counts.daily>0)
  if(!compareCommon){
    const completeMenus=await first(`select count(*)::int mismatches from private.helpeat_outing_rows p
      join public.outing_fixture f on p.establishment_id=(f.venue->>'id')::uuid
      where p.vi::jsonb->'menuCleanupPilot' is distinct from f.venue->'menuCleanupPilot'`)
    assert.equal(completeMenus.mismatches,0)
  }
  if(testRollout){
    const {commonInstall}=await import('./prepare-helpeat-common-install.mjs')
    await pg.query(commonInstall(readFileSync(dailyMigration,'utf8'),load))
    assert.equal((await first("select to_regclass('private.helpeat_outing_rows') is null no_second_catalogue")).no_second_catalogue,true)
    if(liveBuilders){
      for(const signature of ['private.helpeat_common_build_menus(uuid[],boolean)','private.helpeat_common_enqueue()']){
        await pg.query(exactDefinition(signature))
      }
      const {commonRepair}=await import('./prepare-helpeat-common-repair.mjs')
      const before=await first('select private.helpeat_build_catalog_projection(null) payload')
      await pg.query(commonRepair(liveBuilders))
      const after=await first('select private.helpeat_build_catalog_projection(null) payload')
      assert.deepEqual(after,before)
      const cards=after.payload.restaurants
      repairChecks={
        live_builder_output_preserved:true,
        specialty_images:cards.filter(card=>card.specialtyImageUrl==='https://example.test/live-specialty.jpg'
          && card.specialtyImageSource==='ai_generated').length,
        specialty_fallbacks:cards.flatMap(card=>card.dishes).filter(dish=>dish.specialtyFallback
          && dish.id==='00000000-0000-4000-8000-000000008901').length,
        priced_dishes:cards.flatMap(card=>card.dishes).filter(dish=>dish.priceVnd!==null).length,
      }
      assert.ok(repairChecks.specialty_images>0)
      assert.ok(repairChecks.specialty_fallbacks>0)
      assert.ok(repairChecks.priced_dishes>0)
    }
  }
  rest=child(restExe,[],{PGRST_DB_URI:`postgres://authenticator@${address}:${pgPort}/postgres`,
    PGRST_DB_ANON_ROLE:'anon',PGRST_DB_SCHEMAS:'public',PGRST_JWT_SECRET:secret,PGRST_SERVER_HOST:address,
    PGRST_SERVER_PORT:String(restPort),PGRST_DB_POOL:'8',PGRST_LOG_LEVEL:'warn'},'postgrest')
  await ready(rest,url(restPort,'/'))
  edge=child(denoExe,['run','--no-lock','--allow-env',`--allow-net=${address}:${edgePort},${address}:${restPort}`,
    fileURLToPath(localPath)],{HELPEAT_BENCH_EDGE_PORT:String(edgePort),HELPEAT_BENCH_REST_PORT:String(restPort),
    HELPEAT_BENCH_CUTOVER:String(testRollout),
    HELPEAT_BENCH_USER_ID:user,HELPEAT_BENCH_USER_JWT:token,HELPEAT_BENCH_SERVICE_KEY:service,HELPEAT_BENCH_ANON_KEY:anon},'edge')
  await ready(edge,url(edgePort,'/health'))

  if(compareCommon){
    const runCheck=testRollout? (await import('./test-helpeat-common-rollout.mjs')).testCommonRollout
      : (await import('./benchmark-helpeat-common-catalog.mjs')).benchmarkCommon
    const comparison=await runCheck({pg,first,timed,stats,load,cases,criteria,visitLocal,round,getCpu,cpuBetween,
      refreshDaily,refreshOuting,edgeRequest,imports,restPort,url,token,dailyMigration,source})
    writeFileSync(outputPath,JSON.stringify({environment:{database_version:(await first("select current_setting('server_version') v")).v,
      postgrest:run(restExe,['--version']).trim(),edge:run(denoExe,['--version']).split(/\r?\n/)[0],
      hosting:'isolated loopback',paid_calls:0},fixture:benchmark.snapshot,counts,repair:repairChecks,...comparison},null,2)+'\n')
  } else {
  const sql={before:[],after:[]},api={before:[],after:[]}
  const daily=await dailyRequest()
  assert.equal(daily.restaurants.length,counts.daily)
  for(const [i,scenario] of cases.entries()){
    for(const side of (i%2 ? ['after','before'] : ['before','after'])){
      const query=side==='before' ? "select public.restaurant_light_v12_helpeat_source('vi')" :
        "select * from public.restaurant_light_v12_test_projected_source('vi')"
      const row=await first('explain (analyze,buffers,format json) '+query)
      sql[side].push(row['QUERY PLAN'][0]['Execution Time'])
      api[side].push(await edgeRequest(side,scenario))
    }
    assert.equal(api.after[i].digest,api.before[i].digest)
  }
  assert.ok(api.after.every(row=>row.projected===true))
  const forbidden=await fetch(url(restPort,'/rpc/restaurant_light_v12_test_projected_source'),{
    method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},
    body:'{"p_language":"vi"}'})
  assert.ok([401,403,404].includes(forbidden.status))

  const cohort=(await pg.query(`select p.establishment_id id from private.helpeat_catalog_projection p
    join public.restaurant_recommendation_sheets s using(establishment_id)
    group by p.establishment_id order by p.establishment_id limit 6`)).rows.map(r=>r.id)
  assert.ok(cohort.length>=4)
  const beforeState=(await pg.query(`select 'sheet' kind,report_id,stale,stale_reason from public.restaurant_recommendation_sheets where establishment_id=any($1)
    union all select 'publication',report_id,stale,stale_reason from public.current_report_publications where establishment_id=any($1)`,[cohort])).rows
  const pools=await Promise.all(Array.from({length:4},()=>pg.connect()))
  const loadRuns=[]
  try {
    for(const [index,enabled] of [false,true,true,false,false,true].entries()){
      await pg.query("delete from public.reviews where external_review_id like 'bench-%'")
      for(const row of beforeState) {
        const table=row.kind==='sheet'?'restaurant_recommendation_sheets':'current_report_publications'
        await pg.query(`update public.${table} set stale=$2,stale_reason=$3 where report_id=$1`,[row.report_id,row.stale,row.stale_reason])
      }
      await triggerMode(enabled)
      await pg.query('select private.helpeat_outing_set_refresh_enabled($1)',[enabled])
      await refreshDaily()
      if(enabled) await refreshOuting()
      const from=getCpu()
      const result=await imports(cohort,String(index),pools)
      const cpu=cpuBetween(from,getCpu(),result.wall_ms)
      assert.equal(result.rows,1800)
      assert.ok(result.max_in_flight>=2)
      const prior=await state()
      const fallback=await edgeRequest('after')
      assert.equal(fallback.projected,false)
      const traces=await Promise.all([timed(refreshDaily),timed(refreshOuting)])
      const after=await state()
      assert.equal(after.daily_queue,0)
      if(enabled){
        assert.ok(prior.outing_queue>0)
        assert.equal(after.outing_queue,0)
        await checkState()
        assert.equal((await edgeRequest('after')).projected,true)
      }
      loadRuns.push({mode:enabled?'both':'daily_only',import:result,postgres_cpu:cpu,
        dirty_queues:{outing:prior.outing_queue,daily:prior.daily_queue},
        refresh:{daily:traces[0],outing:traces[1]},unrefreshed_read:fallback})
    }
    const sampler=[]
    const sampledBursts=[]
    let active=true
    const worker=(async()=>{
      while(active){await delay(350);if(active)await Promise.all([refreshOuting(),refreshDaily()])}
    })()
    try {
      await Promise.all([
        (async()=>{for(let i=0;i<4;i++){
          sampledBursts.push(await imports(cohort,'sample-'+i,pools))
          if(i<3) await delay(550)
        }})(),
        ...[0,180].map(stagger=>(async()=>{
          await delay(stagger)
          for(let i=0;i<6;i++){
            sampler.push(await edgeRequest('after'))
            await delay(60)
          }
        })()),
      ])
    } finally {active=false;await worker}
    await Promise.all([refreshOuting(),refreshDaily()])
    await checkState()

    // Prove reconciliation can repair missed output without a queued event.
    const revisionBefore=(await state()).outing_revision
    await pg.query(`update private.helpeat_outing_rows set vi=(vi::jsonb||'{"name":"Benchmark drift"}')::text
      where establishment_id=(select establishment_id from private.helpeat_outing_rows order by establishment_id limit 1)`)
    assert.equal(await refreshOuting(),0)
    await pg.query("update private.helpeat_outing_state set reconciled_at=statement_timestamp()-interval '7 hours'")
    const reconciliation=await timed(refreshOuting)
    assert.equal(reconciliation.value,1)
    assert.ok(Number((await state()).outing_revision)>Number(revisionBefore))
    await checkState()

    await pg.query('select private.helpeat_outing_set_refresh_enabled(false)')
    await pg.query('update public.establishments set name=name||$2 where id=$1',[cohort[0],' Bench'])
    const stopped=await first('select private.helpeat_outing_refresh(true) value')
    assert.equal(stopped.value,0)
    assert.equal((await edgeRequest('after')).projected,false)
    await refreshDaily()
    assert.equal((await first('select private.helpeat_projected_catalog()=private.helpeat_build_catalog_projection(null) equal')).equal,true)
    await pg.query('select private.helpeat_outing_set_refresh_enabled(true)')
    assert.equal((await edgeRequest('after')).projected,false)
    const resumed=await timed(refreshOuting)
    await checkState()

    writeFileSync(outputPath,JSON.stringify({environment:{database_version:(await first("select current_setting('server_version') v")).v,
      postgrest:run(restExe,['--version']).trim(),edge:run(denoExe,['--version']).split(/\r?\n/)[0],
      hosting:'self-hosted isolated loopback',auth:'fixture',paid_calls:0,visit_local:visitLocal},fixture:benchmark.snapshot,counts,
      initial_revisions:initial,full_build:{daily_ms:fullDaily.ms,outing_ms:fullOuting.ms,
        postgres_cpu:{daily:dailyCpu,outing:outingCpu}},
      sql:{before:stats(sql.before),after:stats(sql.after),samples:sql},
      api:{before:stats(api.before.map(r=>r.ms)),after:stats(api.after.map(r=>r.ms)),samples:api},
      edge_to_postgrest:{before_ms:stats(api.before.map(r=>r.rpc_ms)),after_ms:stats(api.after.map(r=>r.rpc_ms)),
        before_bytes:stats(api.before.map(r=>r.rpc_bytes)),after_bytes:stats(api.after.map(r=>r.rpc_bytes))},
      imports:loadRuns,during_concurrent_imports:{scheduled_test_interval_ms:350,total:sampler.length,
        direct:sampler.filter(row=>row.projected===false).length,bursts:sampledBursts,samples:sampler},
      checks:{fixed_c_seven_scenarios:true,exact_catalogues_after_refresh:true,outing_vi_fr:true,private_rpc:true,complete_v14_menus:true,
        rollback_stops_forced_and_scheduled_work:true,daily_continues_under_rollback:true,rebuild_before_resume:true,
        periodic_reconciliation:reconciliation,full_rebuild_after_resume:resumed},
      source_sql:{daily_sha256:sha256(readFileSync(dailyMigration)),original_sha256:sha256(readFileSync(baselinePath))},
    },null,2)+'\n')
  } finally {for(const connection of pools) connection.release()}
  }
} catch(error) {
  console.error('Isolated logs:',tmp)
  throw error
} finally {
  for(const proc of [edge,rest]) if(proc?.exitCode===null) proc.kill()
  await pg.end()
  if(started && existsSync(files('data/postmaster.pid'))) control(['-D',files('data'),'-m','fast','-w','stop'])
}
