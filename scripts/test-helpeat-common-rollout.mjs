import assert from 'node:assert/strict'
import { prepare, providerRequest, readSearch, searchIdentity } from '../supabase/functions/_shared/restaurant-light-v12.ts'
import { restaurantV12Handler } from '../supabase/functions/_shared/restaurant-light-v12-api.ts'

export async function testCommonRollout({pg,first,timed,cases,criteria,visitLocal,source,edgeRequest,restPort,url,token}) {
  const tick=()=>pg.query('call private.helpeat_common_tick()')
  const switchReader=(reader,value)=>first('select private.helpeat_common_set_reader($1,$2) enabled',[reader,value])
  const switches=()=>first('select daily_active,outing_active from private.helpeat_common_rollout')
  const dailyRev=async()=>(await first('select private.helpeat_catalog_revision() revision')).revision
  const outingRev=async()=>(await first('select outing_revision from private.helpeat_common_publication')).outing_revision
  const legacy=async(locale='vi')=>(await first('select public.restaurant_light_v12_helpeat_source($1) catalogue',[locale])).catalogue
  const outing=async(locale='vi')=>first('select catalogue::jsonb catalogue,revision,projected from public.helpeat_outing_catalog($1)',[locale])
  const quietDaily=async revision=>{
    const r=await fetch(url(restPort,'/rpc/helpeat_catalog_state'),{method:'POST',headers:{
      authorization:'Bearer '+token,'content-type':'application/json',
    },body:JSON.stringify({p_revision:revision})})
    assert.equal(r.status,200,r.ok?undefined:await r.text())
    return r.json()
  }
  const dailyCatalogue=async()=>(await quietDaily(null)).catalog
  const computed = (catalogue,scenario) => prepare(catalogue,readSearch({...criteria,wish:scenario.wish,party:scenario.party,
    moment:'custom',dateTime:visitLocal}),new Date(source.observed_at),'helpeat','menu_v14',{refined:true})
  const cacheIds=async(catalogue,version)=>{
    return Promise.all(cases.map(s=>{
      const p=computed(catalogue,s)
      const request=providerRequest(p,'terra','compact_v1')
      assert.equal(request.model,'gpt-6.1-terra')
      assert.equal(request.reasoning.effort,'medium')
      return searchIdentity(p,'helpeat:test:'+version,request,'compact_v1')
    }))
  }
  const readCached=async(key,catalogue)=>{
    const candidate=computed(catalogue,cases[0]).candidates[0]
    const cached={choices:[{id:candidate.id,group:candidate.group,reason:'Suggestion de test déjà en cache.',
      cautions:[],unknown:[],unmet:[],dish_refs:[]}]}
    const handler=restaurantV12Handler({
      channel:'test',testCatalogueV14:true,cacheVersion:'retained-review-ratings-v1',now:()=>new Date(source.observed_at),
      authorize:async()=>({user:'fixture',scope:'helpeat:test',organization:null}),catalogue:async()=>catalogue,
      providerKey:()=> 'fixture-cache-only',
      reserve:async(_user,hash)=> hash===key ? {state:'ok',result:cached} : {state:'miss'},
      finish:async()=>assert.fail('Offline cache replay tried to finish a provider request'),
      http:async()=>assert.fail('Offline cache replay tried to contact the provider'),
    })
    const r=await handler(new Request('http://127.0.0.1/',{method:'POST',body:JSON.stringify({
      ...criteria,client:'helpeat',wish:cases[0].wish,party:cases[0].party,moment:'custom',dateTime:visitLocal,
    })}))
    assert.equal(r.status,200)
    assert.equal((await r.json()).source,'cache')
  }
  const queue=async(id)=>first(`select mask,report_attempts,report_error,report_retry_at>now() deferred
    from private.helpeat_common_changes where establishment_id=$1`,[id])
  const storedReports=async(id)=>(await first(`select reports_vi::jsonb reports from private.helpeat_common_catalog
    where establishment_id=$1`,[id])).reports
  const seedReview=(id,tag)=>pg.query(`insert into public.reviews(establishment_id,organization_id,rating,note,external_review_id)
    select id,organization_id,1,'Isolated test','rollout-'||$2 from public.establishments where id=$1`,[id,tag])
  const invalidateReport=id=>pg.query(`update public.current_report_publications set stale=true,stale_reason='OTHER'
    where establishment_id=$1`,[id])

  // Both flags default to the incumbent readers throughout the initial build.
  assert.deepEqual(await switches(),{daily_active:false,outing_active:false})
  await assert.rejects(switchReader('daily',true),{message:'HELPEAT_DAILY_PARITY_REQUIRED',code:'55000'})
  await assert.rejects(switchReader('outing',true),{message:'HELPEAT_OUTING_PARITY_REQUIRED',code:'55000'})
  const beforeVersion=await dailyRev()
  const beforeDaily=await dailyCatalogue()
  const beforeOuting=await legacy()
  const beforeEdge=await edgeRequest('before')
  await pg.query(`
    create role helpeat_fixture_catalog_worker nologin;
    grant usage on schema private to helpeat_fixture_catalog_worker;
    grant execute on procedure private.helpeat_common_tick() to helpeat_fixture_catalog_worker;
    grant execute on function private.helpeat_common_refresh(boolean,integer,text) to helpeat_fixture_catalog_worker;`)
  const worker=await pg.connect()
  let build
  try {
    await worker.query('set role helpeat_fixture_catalog_worker')
    await assert.rejects(worker.query('select * from private.helpeat_common_catalog limit 1'),{code:'42501'})
    build=await timed(()=>worker.query('call private.helpeat_common_tick()'))
  } finally {
    await worker.query('reset role')
    worker.release()
  }
  const commonDaily=(await first('select private.helpeat_common_daily() catalogue')).catalogue
  assert.deepEqual(await switches(),{daily_active:false,outing_active:false})
  assert.deepEqual(commonDaily,beforeDaily)
  for(const language of ['vi','fr']){
    const result=await first('select catalogue::jsonb catalogue,projected from private.helpeat_common_outing($1)',[language])
    assert.equal(result.projected,true)
    assert.deepEqual(result.catalogue,await legacy(language))
  }
  const counts=await first(`select count(*)::int all_establishments,count(daily)::int street_food,
    (select count(*)::int from private.helpeat_common_changes) pending
    from private.helpeat_common_catalog`)
  assert.deepEqual(counts,{all_establishments:103,street_food:56,pending:0})
  const cacheVersion=beforeEdge.cache_version
  const beforeKeys=await cacheIds(beforeOuting,cacheVersion)
  assert.equal((await edgeRequest('after')).projected,false)

  await switchReader('outing',true)
  assert.deepEqual(await switches(),{daily_active:false,outing_active:true})
  assert.deepEqual(await quietDaily(beforeVersion),{revision:beforeVersion,catalog:null})
  await readCached(beforeKeys[0],(await outing()).catalogue)
  await switchReader('outing',false)
  await switchReader('daily',true)
  assert.deepEqual(await switches(),{daily_active:true,outing_active:false})
  assert.deepEqual(await quietDaily(beforeVersion),{revision:beforeVersion,catalog:null})
  assert.equal((await edgeRequest('after')).projected,false)
  await switchReader('outing',true)
  const duringEdge=await edgeRequest('after')
  assert.equal(duringEdge.projected,true)
  assert.equal(duringEdge.cache_version,cacheVersion)
  assert.equal(duringEdge.digest,beforeEdge.digest)
  assert.deepEqual(await cacheIds((await outing()).catalogue,cacheVersion),beforeKeys)
  await readCached(beforeKeys[0],(await outing()).catalogue)
  const denied=await fetch(url(restPort,'/rpc/helpeat_outing_catalog'),{method:'POST',headers:{
    authorization:'Bearer '+token,'content-type':'application/json',
  },body:'{"p_language":"vi"}'})
  assert.equal(denied.status,403)

  // Inject a failure only in the common report adapter. The direct source is
  // left intact, which verifies the reader's existing fresh fallback contract.
  await pg.query(`
    create table private.helpeat_rollout_test_faults(establishment_id uuid primary key,code text);
    alter function private.helpeat_common_build_reports(uuid[]) rename to helpeat_rollout_test_report_builder;
    create function private.helpeat_common_build_reports(p_ids uuid[])
    returns table(establishment_id uuid,vi jsonb,fr jsonb)
    language plpgsql stable set search_path='' as $$
    declare fault text;
    begin
      select f.code into fault from private.helpeat_rollout_test_faults f
      where p_ids is null or f.establishment_id=any(p_ids) order by f.establishment_id limit 1;
      if fault='57014' then perform pg_sleep(3); end if;
      if fault is not null then raise exception 'isolated report fixture failure' using errcode=fault; end if;
      return query select * from private.helpeat_rollout_test_report_builder(p_ids);
    end;
    $$;
    revoke all on function private.helpeat_common_build_reports(uuid[]) from public,anon,authenticated,service_role;`)
  const streetIds=new Set(beforeDaily.restaurants.map(r=>r.id))
  const withReports=beforeOuting.restaurants.filter(r=>r.reportSheets.length&&streetIds.has(r.id))
  const relevant=new Set(cases.flatMap(s=>computed(beforeOuting,s).candidates.map(c=>c.card.id)))
  const broken=withReports.find(r=>relevant.has(r.id)).id
  const healthy=withReports.find(r=>r.id!==broken).id
  assert.ok(broken&&healthy)
  const retainedReport=await storedReports(broken)
  await pg.query("insert into private.helpeat_rollout_test_faults values($1,'22023')",[broken])
  await invalidateReport(broken)
  await invalidateReport(healthy)
  await seedReview(broken,'first')
  await tick()
  const dailyAfterFailure=await dailyRev()
  assert.notEqual(dailyAfterFailure,beforeVersion)
  assert.deepEqual(await queue(broken),{mask:4,report_attempts:1,report_error:'22023',deferred:true})
  assert.equal(await queue(healthy),undefined)
  assert.deepEqual(await storedReports(healthy),[])
  assert.deepEqual(await storedReports(broken),retainedReport)
  assert.equal((await outing()).projected,false)
  assert.deepEqual((await outing()).catalogue,await legacy())

  // A second import for the same venue must clear its rating bit without
  // removing the report retry or suppressing the new Daily revision.
  await seedReview(broken,'second')
  await tick()
  const dailyWhileDeferred=await dailyRev()
  assert.notEqual(dailyWhileDeferred,dailyAfterFailure)
  assert.deepEqual(await queue(broken),{mask:4,report_attempts:1,report_error:'22023',deferred:true})
  await pg.query("update private.helpeat_common_changes set report_retry_at=now()-interval '1 second' where establishment_id=$1",[broken])
  await tick()
  assert.deepEqual(await queue(broken),{mask:4,report_attempts:2,report_error:'22023',deferred:true})
  await pg.query('delete from private.helpeat_rollout_test_faults where establishment_id=$1',[broken])
  await pg.query("update private.helpeat_common_changes set report_retry_at=now()-interval '1 second' where establishment_id=$1",[broken])
  await tick()
  assert.equal(await queue(broken),undefined)
  assert.equal(await dailyRev(),dailyWhileDeferred)
  assert.deepEqual(await storedReports(broken),[])
  assert.equal((await outing()).projected,true)

  // An unexpected database error aborts the report transaction, rather than
  // burying it as a data error. Daily must still have committed in the CALL.
  await pg.query("insert into private.helpeat_rollout_test_faults values($1,'XX000')",[healthy])
  await pg.query("update public.current_report_publications set stale=true,stale_reason='CORPUS_CHANGED' where establishment_id=$1",[healthy])
  await seedReview(healthy,'infra')
  await assert.rejects(tick,{code:'XX000'})
  assert.notEqual(await dailyRev(),dailyWhileDeferred)
  assert.equal((await queue(healthy)).mask,4)
  await pg.query('delete from private.helpeat_rollout_test_faults where establishment_id=$1',[healthy])
  await tick()
  assert.equal(await queue(healthy),undefined)

  // Set the timeout on the session before the top-level CALL, as a bounded
  // Cron session would. A real cancellation must leave the core result durable.
  const beforeTimeout=await dailyRev()
  await pg.query("insert into private.helpeat_rollout_test_faults values($1,'57014')",[healthy])
  await invalidateReport(healthy)
  await seedReview(healthy,'timeout')
  const client=await pg.connect()
  try {
    await client.query("set statement_timeout='500ms'")
    await assert.rejects(client.query('call private.helpeat_common_tick()'),{
      code:'57014',message:'canceling statement due to statement timeout',
    })
  } finally {
    await client.query('reset statement_timeout')
    client.release()
  }
  assert.notEqual(await dailyRev(),beforeTimeout)
  assert.equal((await queue(healthy)).mask,4)
  await pg.query('delete from private.helpeat_rollout_test_faults where establishment_id=$1',[healthy])
  await tick()
  assert.equal(await queue(healthy),undefined)

  // Report edits alone affect Light V12 only. Use a restaurant present in
  // the candidates and verify both the public Daily cache and Light AI key.
  const reportVersion=await outingRev()
  const dailyBeforeReport=await dailyRev()
  const reportKeysBefore=await cacheIds((await outing()).catalogue,cacheVersion)
  await pg.query("update public.current_report_publications set stale=true,stale_reason='CORPUS_CHANGED' where establishment_id=$1",[broken])
  await tick()
  assert.equal(await dailyRev(),dailyBeforeReport)
  assert.deepEqual(await quietDaily(dailyBeforeReport),{revision:dailyBeforeReport,catalog:null})
  assert.notEqual(await outingRev(),reportVersion)
  const reportKeysAfter=await cacheIds((await outing()).catalogue,cacheVersion)
  assert.ok(reportKeysAfter.some((key,i)=>key!==reportKeysBefore[i]))

  // A price-only event changes the Daily publication but leaves the Light
  // candidate menu labels, report set and recommendation keys untouched.
  const candidates=await dailyCatalogue()
  const ids=(await pg.query(`select r.id,array(select item->>'id'
    from jsonb_array_elements(r.result->'comparisonOffers') item) offers
    from private.menu_dish_ai_runs r where r.contract='menu-dish-ai-v14'`)).rows
  const priced=candidates.restaurants.flatMap(r=>{
    const offers=ids.find(x=>x.id===r.id)?.offers
    return r.dishes.filter(d=>offers?.includes(d.id)).map(d=>({r:r.id,d:d.id}))
  })[0]
  assert.ok(priced)
  const outingBeforePrice=await outingRev()
  await pg.query(`update private.menu_dish_ai_runs r set result=jsonb_set(result,'{comparisonOffers}',(
    select jsonb_agg(case when item->>'id'=$2 then jsonb_set(item,'{offer,price}',
      '{"amountVnd":77777,"byContext":{"general":{"minVnd":77777,"maxVnd":78777}}}') else item end order by ord)
    from jsonb_array_elements(r.result->'comparisonOffers') with ordinality as o(item,ord)
  )) where id=$1`,[priced.r,priced.d])
  await tick()
  const dailyAfterPrice=await dailyRev()
  const uncachedDaily=await quietDaily(dailyBeforeReport)
  assert.notEqual(dailyAfterPrice,dailyBeforeReport)
  assert.equal(uncachedDaily.catalog.restaurants.find(r=>r.id===priced.r).dishes.find(d=>d.id===priced.d).priceVnd,77777)
  assert.equal(await outingRev(),outingBeforePrice)
  assert.deepEqual(await cacheIds((await outing()).catalogue,cacheVersion),reportKeysAfter)

  // Keep the old Daily worker and publication. In this run it is behind and
  // the switch must catch it up before routing Daily to it.
  const dailyRollback=await timed(()=>switchReader('daily',false))
  assert.deepEqual(await switches(),{daily_active:false,outing_active:true})
  assert.equal((await outing()).projected,true)
  assert.equal(await outingRev(),outingBeforePrice)
  assert.deepEqual(await dailyCatalogue(),uncachedDaily.catalog)
  const rollbackVersion=await dailyRev()
  assert.ok(Number(rollbackVersion.split(':')[0])>Number(dailyAfterPrice.split(':')[0]))
  assert.deepEqual(await quietDaily(rollbackVersion),{revision:rollbackVersion,catalog:null})
  await switchReader('daily',true)
  assert.equal(await dailyRev(),rollbackVersion)

  const reportLock=await pg.connect()
  const rollbackClient=await pg.connect()
  let outingRollback
  try {
    await reportLock.query('begin')
    await reportLock.query("select pg_advisory_xact_lock(hashtextextended('helpeat-common-catalog',0))")
    await rollbackClient.query("set lock_timeout='200ms'")
    outingRollback=await timed(()=>rollbackClient.query("select private.helpeat_common_set_reader('outing',false)"))
  } finally {
    await reportLock.query('rollback')
    await rollbackClient.query('reset lock_timeout')
    reportLock.release()
    rollbackClient.release()
  }
  assert.deepEqual(await switches(),{daily_active:true,outing_active:false})
  assert.deepEqual(await quietDaily(rollbackVersion),{revision:rollbackVersion,catalog:null})
  const oldEdge=await edgeRequest('after')
  assert.equal(oldEdge.projected,false)
  assert.equal(oldEdge.cache_version,cacheVersion)
  assert.deepEqual(await cacheIds((await outing()).catalogue,cacheVersion),reportKeysAfter)
  await readCached(reportKeysAfter[0],(await outing()).catalogue)
  await switchReader('outing',true)
  assert.equal((await edgeRequest('after')).projected,true)
  assert.equal((await first('select count(*)::int rows from private.helpeat_catalog_projection')).rows,56)
  return {
    shadow_build:{ms:build.ms,...counts,readers_switched_during_build:false,separate_outing_projection_installed:false},
    failure_isolation:{healthy_report_published:true,failed_report_retained:true,legacy_outing_fallback:true,
      attempts_before_recovery:2,core_commits_during_failures:4,retry_recovered:true,
      unhandled_report_error_keeps_daily:true,report_statement_timeout_keeps_daily:true},
    caches:{daily_legacy_token_reused_on_cutover:true,daily_report_only_token_unchanged:true,
      daily_price_change_invalidates:true,outing_price_only_key_unchanged:true,outing_relevant_report_key_changes:true,
      outing_cache_version:cacheVersion,outing_identical_keys_during_cutover_and_rollback:true,
      outing_existing_cache_replayed:true},
    rollback:{daily_ms:dailyRollback.ms,outing_ms:outingRollback.ms,legacy_daily_kept:true,
      daily_rebuilds_legacy_if_behind:true,daily_token_collision_avoided:true,independent_readers:true,
      outing_rollback_with_publication_lock_held:true,outing_first_cutover_preserves_daily:true},
    permissions:{outing_rpc_denied_to_authenticated:true,worker_call_without_table_access:true},
  }
}
