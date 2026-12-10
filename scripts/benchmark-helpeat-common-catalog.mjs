import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'
import { commonCatalogBuilders, commonCatalogTriggers } from './helpeat-common-catalog-builders.mjs'
import { prepare, providerRequest, readSearch } from '../supabase/functions/_shared/restaurant-light-v12.ts'

export async function benchmarkCommon(ctx) {
  const {pg,first,timed,stats,load,cases,criteria,visitLocal,round,getCpu,cpuBetween,refreshDaily,refreshOuting,
    edgeRequest,imports,restPort,url,token,dailyMigration,source} = ctx
  const dailySql=readFileSync(dailyMigration,'utf8').replaceAll('\r\n','\n')
  const outingSql=load('./sql/helpeat-outing-projection.sql').replaceAll('\r\n','\n')
  await pg.query(commonCatalogBuilders(dailySql,outingSql))
  await pg.query(load('./sql/helpeat-common-catalog.sql'))
  await pg.query(commonCatalogTriggers(dailySql,outingSql))

  const defs=(await pg.query(`select pg_get_functiondef(signature::regprocedure) sql
    from unnest(array['private.helpeat_catalog_revision()','private.helpeat_projected_catalog()',
      'public.restaurant_light_v12_test_projected_source(text)']) signature`)).rows.map(r=>r.sql+';').join('\n')
  const commonDefinitions=`
    create or replace function private.helpeat_catalog_revision()
    returns text language sql stable set search_path='' as $$select private.helpeat_common_daily_revision()$$;
    create or replace function private.helpeat_projected_catalog()
    returns jsonb language sql stable set search_path='' as $$select private.helpeat_common_daily()$$;
    create or replace function public.restaurant_light_v12_test_projected_source(p_language text)
    returns table(catalogue json,revision bigint,projected boolean)
    language sql stable security definer set search_path='' as $$select * from private.helpeat_common_outing(p_language)$$;`
  async function bind(mode){
    await pg.query(`do $$declare t record;begin
      for t in select tgrelid::regclass rel,tgname from pg_trigger where not tgisinternal
        and tgname ~ '^helpeat_(catalog|outing|common)_(insert|update|delete|truncate)$'
      loop execute format('alter table %s %s trigger %I',t.rel,
        case when (t.tgname like 'helpeat_common_%') = ${mode==='B'} then 'enable' else 'disable' end,t.tgname);
      end loop;
    end$$`)
    await pg.query(mode==='A'?defs:commonDefinitions)
    const {active}=await first(`select count(*)::int active from pg_trigger where tgenabled='O'
      and tgname ~ '^helpeat_(catalog|outing|common)_(insert|update|delete|truncate)$'
      and (tgname like 'helpeat_common_%')<>$1`,[mode==='B'])
    assert.equal(active,0)
  }
  const flush=async client=>{await client.query('select pg_stat_force_next_flush()');await client.query('select pg_stat_clear_snapshot()')}
  const tracked=async()=>{
    await pg.query('select pg_stat_clear_snapshot()')
    return (await first(`select coalesce(sum(calls),0)::int calls from pg_stat_user_functions where funcname='menu_v14_published_offers'`)).calls
  }
  const oldStats=async (full=false)=>{
    const d=await pg.connect(),o=await pg.connect()
    const before=await tracked()
    try{
      const [r,c]=await Promise.all([
        timed(()=>d.query('select private.helpeat_refresh_catalog_projection($1) value',[full])),
        timed(()=>o.query('select private.helpeat_outing_refresh($1) value',[full])),
      ])
      await Promise.all([flush(d),flush(o)])
      return {daily_changed:r.value.rows[0].value,outing_changed:c.value.rows[0].value,
        daily_publish_ms:r.ms,outing_publish_ms:c.ms,offer_calls:await tracked()-before}
    }finally{d.release();o.release()}
  }
  const sharedStats=async (full=false)=>{
    const before=await tracked()
    const c=await pg.connect()
    try{
      const result=await timed(()=>c.query('select private.helpeat_common_refresh($1) value',[full]))
      await flush(c)
      return {...result.value.rows[0].value,daily_publish_ms:result.ms,outing_publish_ms:result.ms,offer_calls:await tracked()-before}
    }finally{c.release()}
  }
  const row=async(locale='vi',client=pg)=>(await client.query(`select d.daily,d.rev,o.catalogue::jsonb outing,o.revision outing_revision,o.projected
    from (select private.helpeat_projected_catalog() daily,private.helpeat_catalog_revision() rev) d
    cross join public.restaurant_light_v12_test_projected_source($1) o`,[locale])).rows[0]
  const storage=async names=>{
    const {bytes}=await first(`select sum(pg_total_relation_size(to_regclass('private.'||name)))::bigint bytes
      from unnest($1::text[]) name`,[names])
    return Number(bytes)
  }
  const reading=async(sql)=> (await first('explain (analyze,buffers,format json) '+sql))['QUERY PLAN'][0]['Execution Time']
  async function dailyApi(route,body){
    const start=performance.now()
    const r=await fetch(url(restPort,'/rpc/'+route),{method:'POST',headers:{authorization:'Bearer '+token,
      'content-type':'application/json'},body:JSON.stringify(body)})
    const buffer=await r.arrayBuffer()
    const ms=round(performance.now()-start)
    assert.equal(r.status,200,r.ok?undefined:new TextDecoder().decode(buffer))
    return {ms,bytes:buffer.byteLength,payload:JSON.parse(Buffer.from(buffer))}
  }

  const full={}
  const initial={}
  // Compare complete reconciliations after both publications exist, excluding
  // initial table population from either side's measured work.
  await sharedStats(true)
  for(const mode of ['A','B']){
    await bind(mode)
    const start=getCpu()
    const build=await timed(mode==='A'?()=>oldStats(true):()=>sharedStats(true))
    const cpu=cpuBetween(start,getCpu(),build.ms)
    initial[mode]={vi:await row(),fr:await row('fr')}
    const denied=await fetch(url(restPort,'/rpc/restaurant_light_v12_test_projected_source'),{
      method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},
      body:'{"p_language":"vi"}',
    })
    assert.equal(denied.status,403)
    const noGoogle=await fetch(url(restPort,'/rpc/helpeat_catalog'),{method:'POST',
      headers:{'content-type':'application/json'},body:'{}'})
    assert.ok([401,403,404].includes(noGoogle.status))
    full[mode]={...build,cpu,storage_bytes:await storage(mode==='A'?[
      'helpeat_catalog_projection','helpeat_catalog_publication','helpeat_catalog_changes','helpeat_catalog_change_seq',
      'helpeat_outing_rows','helpeat_outing_state','helpeat_outing_changes','helpeat_outing_change_id',
    ]:['helpeat_common_catalog','helpeat_common_publication','helpeat_common_changes','helpeat_common_change_id'])}
  }
  assert.deepEqual(initial.A,initial.B)
  const initialMenus=source.catalogue.restaurants.filter(r=>r.menuCleanupPilot)
  const labels=(r,lang)=>r?.menuCleanupPilot?.[lang]?.filter(x=>typeof x==='string').sort()
  for(const r of initialMenus){
    const trial=initial.B.vi.outing.restaurants.find(v=>v.id===r.id)
    for(const lang of ['vi','fr'])assert.deepEqual(labels(trial,lang),labels(r,lang))
  }
  const dailyEngine=await import(pathToFileURL(resolve(dirname(dailyMigration),'../functions/helpeat-daily/recommendation.mjs')).href)
  const dailyCases=[]
  for(const meal of ['breakfast','lunch','dinner']){
    const context=(mode)=>dailyEngine.prepareRecommendationContext({catalog:initial[mode].vi.daily,
      habits:[],meals:[],target:{date:visitLocal.slice(0,10),meal},today:visitLocal.slice(0,10),
      zone:null,coordinates:{lat:criteria.origin.latitude,lng:criteria.origin.longitude},locale:'vi'})
    const a=context('A'),b=context('B')
    assert.deepEqual(a,b)
    const request=(value)=>dailyEngine.providerRequest(value.context,{model:'gpt-6.1-terra',effort:'low'})
    assert.deepEqual(request(a),request(b))
    assert.equal(request(b).reasoning.effort,'low')
    assert.ok(b.context.candidates.length>0)
    dailyCases.push({meal,candidates:b.context.candidates.length})
  }
  const outingCases=cases.map(s=>{
    const get=(mode)=>prepare(initial[mode].vi.outing,
      readSearch({...criteria,wish:s.wish,party:s.party,moment:'custom',dateTime:visitLocal}),
      new Date(source.observed_at),'helpeat','menu_v14',{refined:true})
    const a=get('A'),b=get('B')
    assert.deepEqual(a,b)
    const request=providerRequest(b,'terra','compact_v1')
    assert.deepEqual(providerRequest(a,'terra','compact_v1'),request)
    assert.equal(request.reasoning.effort,'medium')
    return {scenario:s.scenario,candidates:b.candidates.length}
  })
  const measurements={A:[],B:[]}
  for(let block=0;block<4;block++) {
    for(const mode of block%2?['B','A']:['A','B']){
      await bind(mode)
      for(const scenario of cases.slice(block*2,block*2+2)){
        const sql={daily:await reading('select private.helpeat_projected_catalog()'),
          daily_revision:await reading('select private.helpeat_catalog_revision()'),
          outing:await reading("select * from public.restaurant_light_v12_test_projected_source('vi')")}
        const daily=await dailyApi('helpeat_catalog',{})
        assert.deepEqual(daily.payload,initial[mode].vi.daily)
        const dailyWarm=await dailyApi('helpeat_catalog_state',{p_revision:initial[mode].vi.rev})
        assert.deepEqual(dailyWarm.payload,{revision:initial[mode].vi.rev,catalog:null})
        const outing=await edgeRequest('after',scenario)
        assert.ok(outing.projected)
        measurements[mode].push({scenario:scenario.scenario,sql_ms:sql,
          daily_api:{ms:daily.ms,bytes:daily.bytes},daily_warm_api:{ms:dailyWarm.ms,bytes:dailyWarm.bytes},outing_api:outing})
      }
    }
  }
  assert.deepEqual(measurements.A.map(r=>r.outing_api.digest),measurements.B.map(r=>r.outing_api.digest))

  const cohort=(await pg.query(`select p.establishment_id id from private.helpeat_catalog_projection p
    join public.restaurant_recommendation_sheets s using(establishment_id)
    where exists(select from private.menu_dish_ai_runs r where r.id=p.establishment_id and r.contract='menu-dish-ai-v14')
    group by p.establishment_id order by p.establishment_id limit 6`)).rows.map(r=>r.id)
  assert.equal(cohort.length,6)
  const original=(await pg.query(`select 'sheet' kind,establishment_id,report_id,stale,stale_reason
    from public.restaurant_recommendation_sheets where establishment_id=any($1)
    union all select 'publication',establishment_id,report_id,stale,stale_reason
    from public.current_report_publications where establishment_id=any($1)`,[cohort])).rows
  const changedReports=new Set(original.filter(r=>!r.stale).map(r=>r.establishment_id))
  const clients=await Promise.all(Array.from({length:4},()=>pg.connect()))
  const runs=[]
  try{
    for(const [index,mode] of ['A','B','B','A','A','B'].entries()){
      await bind(mode)
      await pg.query("delete from public.reviews where external_review_id like 'bench-%'")
      for(const r of original) {
        const t=r.kind==='sheet'?'restaurant_recommendation_sheets':'current_report_publications'
        await pg.query(`update public.${t} set stale=$2,stale_reason=$3 where report_id=$1`,[r.report_id,r.stale,r.stale_reason])
      }
      const refresh=mode==='A'?oldStats:sharedStats
      await refresh(true)
      const beforeCpu=getCpu()
      const batch=await imports(cohort,'common-'+index,clients)
      const importCpu=cpuBetween(beforeCpu,getCpu(),batch.wall_ms)
      assert.equal(batch.rows,1800)
      const pending=await first(mode==='A'?`select (select count(*)::int from private.helpeat_catalog_changes)+
        (select count(*)::int from private.helpeat_outing_changes) pending`:
        'select count(*)::int pending from private.helpeat_common_changes')
      assert.equal(pending.pending,mode==='A'?12:6)
      const dirtyReader=await pg.connect()
      const dirtyOffersBefore=await tracked()
      let dirty
      try{
        dirty=await timed(async()=>(await dirtyReader.query(`select projected,md5(catalogue::jsonb::text) fingerprint
          from public.restaurant_light_v12_test_projected_source('vi')`)).rows[0])
        await flush(dirtyReader)
      }finally{dirtyReader.release()}
      const dirtyOffers=await tracked()-dirtyOffersBefore
      assert.equal(dirty.value.projected,false)
      if(mode==='B')assert.equal(dirtyOffers,0)
      const {rev}=await first('select private.helpeat_catalog_revision() rev')
      const refreshCpu=getCpu()
      const simultaneousStart=performance.now()
      const [update,duringDaily]=await Promise.all([
        timed(()=>refresh()),dailyApi('helpeat_catalog_state',{p_revision:rev}),
      ])
      const simultaneousMs=round(performance.now()-simultaneousStart)
      const projectionCpu=cpuBetween(refreshCpu,getCpu(),simultaneousMs)
      if(mode==='B'){
        assert.equal(update.value.menu_rows,0)
        assert.equal(update.value.offer_calls,0)
        assert.equal(update.value.rating_rows,6)
        assert.equal(update.value.report_rows,changedReports.size)
      }
      const after=await row()
      assert.ok(after.projected)
      assert.deepEqual(after.daily,(await first('select private.helpeat_build_catalog_projection(null) daily')).daily)
      assert.deepEqual(after.outing,(await first("select public.restaurant_light_v12_helpeat_source('vi') outing")).outing)
      assert.equal(dirty.value.fingerprint,(await first(`select md5(catalogue::jsonb::text) fingerprint
        from public.restaurant_light_v12_test_projected_source('vi')`)).fingerprint)
      runs.push({mode,imports:batch,import_cpu:importCpu,queue_rows:pending.pending,update,update_cpu:projectionCpu,
        update_and_daily_check_ms:simultaneousMs,
        daily_api_during_update:{ms:duringDaily.ms,bytes:duringDaily.bytes,served_catalogue:duringDaily.payload.catalog!==null},
        dirty_read:{elapsed_with_hash_ms:dirty.ms,offer_calls:dirtyOffers}})
    }
  }finally{for(const c of clients)c.release()}

  await bind('B')
  const changed=cohort[0]
  const beforeReport=await row()
  await pg.query("update public.current_report_publications set stale=true,stale_reason='OTHER' where establishment_id=$1",[changed])
  const reportOnly=await sharedStats()
  const afterReport=await row()
  assert.equal(reportOnly.menu_rows,0)
  assert.equal(reportOnly.rating_rows,0)
  assert.equal(reportOnly.report_rows,1)
  assert.equal(afterReport.rev,beforeReport.rev)
  assert.notEqual(afterReport.outing_revision,beforeReport.outing_revision)
  const beforePrice=await row()
  const {ids:offerIds}=await first(`select array(select item->>'id' from jsonb_array_elements(result->'comparisonOffers') item)
    ids from private.menu_dish_ai_runs where id=$1`,[changed])
  const priced=beforePrice.daily.restaurants.find(r=>r.id===changed).dishes.find(d=>offerIds.includes(d.id))
  assert.ok(priced)
  await pg.query(`update private.menu_dish_ai_runs r set result=jsonb_set(result,'{comparisonOffers}',(
      select jsonb_agg(case when item->>'id'=$2 then jsonb_set(item,'{offer,price}',
        '{"amountVnd":77777,"byContext":{"general":{"minVnd":77777,"maxVnd":78777}}}') else item end order by ord)
      from jsonb_array_elements(r.result->'comparisonOffers') with ordinality as o(item,ord)
    )) where id=$1`,[changed,priced.id])
  const priceReader=await pg.connect()
  let queuedPrice,priceReadOffers
  try {
    await flush(priceReader)
    const beforeRead=await tracked()
    queuedPrice=await row('vi',priceReader)
    await flush(priceReader)
    priceReadOffers=await tracked()-beforeRead
  } finally {priceReader.release()}
  assert.equal(priceReadOffers,1)
  assert.equal(queuedPrice.projected,false)
  assert.deepEqual(queuedPrice.outing,beforePrice.outing)
  const priceOnly=await sharedStats()
  const afterPrice=await row()
  assert.equal(priceOnly.menu_rows,1)
  assert.equal(priceOnly.offer_scopes,1)
  assert.equal(priceOnly.offer_calls,1)
  assert.equal(priceOnly.rating_rows,0)
  assert.equal(priceOnly.report_rows,0)
  assert.deepEqual(afterPrice.daily,(await first('select private.helpeat_build_catalog_projection(null) daily')).daily)
  assert.deepEqual(beforePrice.outing,afterPrice.outing)
  assert.equal(afterPrice.outing_revision,beforePrice.outing_revision)
  assert.notEqual(afterPrice.rev,beforePrice.rev)
  assert.equal(afterPrice.daily.restaurants.find(r=>r.id===changed).dishes.find(x=>x.id===priced.id).priceVnd,77777)

  // A retired establishment must be hidden at once by the original Daily
  // identity guard, and must force direct reading for Outing while dirty.
  await pg.query('update public.establishments set active=false where id=$1',[changed])
  const inactive=await row()
  assert.equal(inactive.projected,false)
  assert.equal(inactive.daily.restaurants.some(r=>r.id===changed),false)
  await sharedStats()
  assert.equal((await row()).outing.restaurants.some(r=>r.id===changed),false)
  await pg.query('update public.establishments set active=true where id=$1',[changed])
  await sharedStats()
  assert.equal((await row()).outing.restaurants.some(r=>r.id===changed),true)

  const timing=mode=>Object.fromEntries(Object.entries({
    daily_sql:r=>r.sql_ms.daily,daily_revision_sql:r=>r.sql_ms.daily_revision,
    outing_sql:r=>r.sql_ms.outing,daily_api:r=>r.daily_api.ms,daily_warm_api:r=>r.daily_warm_api.ms,
    outing_api:r=>r.outing_api.ms,
  }).map(([key,get])=>[key,stats(measurements[mode].map(get))]))
  return {full,measurements,timing:{A:timing('A'),B:timing('B')},runs,
    equivalence:{catalogues_vi_fr_and_initial_revisions:true,complete_frozen_menus:initialMenus.length,
      daily_cases:dailyCases,outing_cases:outingCases,daily_street_food:initial.B.vi.daily.restaurants.length,
      all_establishments:initial.B.vi.outing.restaurants.length,outing_dirty_fallback:true,
      permissions:true,daily_identity_guard:true,daily_unchanged_under_report_edit:true,
      report_only:reportOnly,price_only:priceOnly,price_pending_offer_calls:priceReadOffers}}
}
