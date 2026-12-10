import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { PGlite } from '@electric-sql/pglite'
import { restaurantV12Handler } from '../supabase/functions/_shared/restaurant-light-v12-api.ts'
import { prepare, providerRequest, readSearch, results, validatedChoices, type Catalogue } from '../supabase/functions/_shared/restaurant-light-v12.ts'

const [snapshotPath, baselineSql, outputPath] = process.argv.slice(2)
if (!snapshotPath || !baselineSql || !outputPath) {
  throw Error('Usage: node scripts/benchmark-light-v12-projection.ts <private snapshot> <original SQL definitions> <result JSON>')
}
const read = (path:string) => readFileSync(new URL(path,import.meta.url),'utf8')
type ArchivedCase = {
  id:string; variant:string; scenario:string; wish:string; party:number;
  recommendations:{restaurant:string; candidate_ref:string; group:string; reason:string; cautions:string[];
    unknown:string[]; unmet:string[]; result_cautions:string[]; dishes:{menu_ref:number; name:string}[]}[];
}
const archive = JSON.parse(read('../docs/light-v12-v14/campagne-terra-medium-abc.json')) as {
  snapshot:{observed_at:string;sha256:string};results:ArchivedCase[]
}
const criteria = JSON.parse(read('../docs/light-v12-v14/adaptatif.json')).criteria
const cases = archive.results.filter(row=>row.variant==='C')
const snapshot = readFileSync(snapshotPath)
const hash = (data:string|Buffer) => createHash('sha256').update(data).digest('hex')
assert.equal(hash(snapshot),archive.snapshot.sha256)
const frozen = JSON.parse(snapshot.toString('utf8').replace(/^\uFEFF/,'')).rows[0] as {
  catalogue:Catalogue; observed_at:string; read_only:string
}
assert.equal(frozen.read_only,'on')
assert.equal(cases.length,7)
const now = new Date(frozen.observed_at)
const db = new PGlite()
const old = "select public.restaurant_light_v12_helpeat_source($1) as catalogue"
const fast = "select * from public.restaurant_light_v12_test_projected_source($1)"
type Read = {catalogue:Catalogue;revision?:number;projected?:boolean}
const source = async (sql:string,locale='vi') => (await db.query<Read>(sql,[locale])).rows[0]
const scalar = async (sql:string,args:unknown[] = []) => (await db.query<{value:number}>(sql,args)).rows[0].value
const refresh = (full=false) => scalar('select private.helpeat_outing_refresh($1) as value',[full])
const prepared = (catalogue:Catalogue, scenario:typeof cases[number], locale='vi') =>
  prepare(catalogue,readSearch({...criteria,locale,wish:scenario.wish,party:scenario.party}),
    now,'helpeat','menu_v14',{refined:true})
const choices = (scenario:typeof cases[number], p:ReturnType<typeof prepare>) => ({
  choices:scenario.recommendations.map(item=>{
    const candidate=p.candidates.find(c=>c.id===item.candidate_ref)
    assert.equal(candidate?.card.name,item.restaurant)
    return {id:item.candidate_ref,group:item.group,reason:item.reason,cautions:item.cautions,
      unknown:item.unknown,unmet:item.unmet,
      dish_refs:item.dishes.map(dish=>candidate!.input.menu.indexOf(dish.name)+1)}
  }),
})
const ms = (value:number)=>Number(value.toFixed(3))
const distribution = (samples:number[]) => ({
  samples_ms:samples.map(ms), min_ms:ms(Math.min(...samples)),max_ms:ms(Math.max(...samples)),
  mean_ms:ms(samples.reduce((sum,value)=>sum+value,0)/samples.length),
  median_ms:ms([...samples].sort((a,b)=>a-b)[Math.floor(samples.length/2)]),
})
const measure = async <T>(work:()=>Promise<T>)=>{
  const start=performance.now()
  const value=await work()
  return {value,ms:performance.now()-start}
}
const normalize = (catalogue:Catalogue) => {
  const byName = (a:{name:string},b:{name:string})=>a.name.localeCompare(b.name,'vi')
  return {dishTerms:[...catalogue.dishTerms].sort(byName),
    restaurants:catalogue.restaurants.map(r=>({...r,menu:[...(r.menu??[])].sort(byName)}))}
}

try {
  const [schema,populate]=read('./sql/helpeat-outing-projection-fixture.sql')
    .split('-- Load the snapshot into the two staging tables here.')
  await db.exec(schema)
  await db.query('insert into public.outing_fixture select * from jsonb_array_elements($1)',
    [JSON.stringify(frozen.catalogue.restaurants)])
  await db.query('insert into public.outing_fixture_terms select * from jsonb_array_elements($1)',
    [JSON.stringify(frozen.catalogue.dishTerms)])
  await db.exec(populate)
  await db.exec(readFileSync(baselineSql,'utf8'))
  await db.exec(read('./sql/helpeat-outing-projection.sql'))
  assert.equal((await source(fast)).projected,false)
  const build = await measure(()=>refresh(true))
  assert.equal(build.value,frozen.catalogue.restaurants.length)
  const before = await source(old)
  const after = await source(fast)
  assert.equal(after.projected,true)
  assert.deepEqual(after.catalogue,before.catalogue)
  assert.deepEqual(normalize(before.catalogue),normalize(frozen.catalogue))
  const french = {before:await source(old,'fr'),after:await source(fast,'fr')}
  assert.deepEqual(french.after.catalogue,french.before.catalogue)

  const replays = new Map<string,ReturnType<typeof choices>>()
  const regression = cases.map(scenario=>{
    const earlier=prepared(before.catalogue,scenario)
    const later=prepared(after.catalogue,scenario)
    const frozenPrepared=prepared(frozen.catalogue,scenario)
    assert.deepEqual(later,earlier)
    const menuSets = (p:ReturnType<typeof prepare>) => p.candidates.map(c=>[c.id,c.card.id,c.group,[...c.input.menu].sort()])
    assert.deepEqual(menuSets(later),menuSets(frozenPrepared))
    for (const item of scenario.recommendations) for (const dish of item.dishes) {
      const rawCandidate=frozenPrepared.candidates.find(c=>c.id===item.candidate_ref)
      assert.equal(rawCandidate?.input.menu[dish.menu_ref-1],dish.name)
    }
    const modelInput = providerRequest(later,'terra','compact_v1')
    assert.deepEqual(modelInput,providerRequest(earlier,'terra','compact_v1'))
    assert.equal(modelInput.model,'gpt-6.1-terra')
    assert.equal(modelInput.reasoning.effort,'medium')
    const raw=choices(scenario,later)
    replays.set(scenario.id,raw)
    const checked=validatedChoices(raw,later)
    assert.ok(checked)
    const response=results(later,checked,'cache')
    const recommendations=[...response.main,...response.alternatives]
    const changes = recommendations.flatMap(item=>{
      const original=scenario.recommendations.find(row=>row.restaurant===item.name)
      assert.ok(original)
      const dishes=original.dishes.map(dish=>dish.name)
      const cautions=original.result_cautions
      if (JSON.stringify(dishes)===JSON.stringify(item.suggestedDishes)
        && JSON.stringify(cautions)===JSON.stringify(item.cautions)) return []
      return [{restaurant:item.name, dishes_before:dishes,dishes_after:item.suggestedDishes,
        cautions_before:cautions,cautions_after:item.cautions}]
    })
    return {id:scenario.id,name:scenario.scenario,candidate_count:later.candidates.length,
      result_count:recommendations.length, shortlist:later.candidates.map(c=>[c.card.name,c.group]),
      same_preselection:true,same_model_payload:true,request_sha256:hash(JSON.stringify(modelInput)),changes}
  })
  const maxi = regression.find(row=>row.id==='C4')?.changes.find(row=>row.restaurant==="MaXi's")
  assert.deepEqual(maxi?.dishes_after,['Beef Bulgogi with Rice'])
  const cautions = regression.find(row=>row.id==='C7')?.changes.find(row=>row.restaurant==='I Restaurant')
  assert.equal(cautions?.cautions_after.length,3)
  assert.ok(cautions?.cautions_after.some(text=>text.includes('mực chưa làm sạch')))
  assert.equal(regression.find(row=>row.id==='C7')?.changes.find(row=>row.restaurant==='Nhà hàng Green Home')?.cautions_after.length,1)

  // Loopback HTTP around the actual handler. Stub auth/cache; reject any network
  // attempt by the provider dependency.
  let providerCalls=0
  const handlers = new Map([['before',old],['after',fast]].map(([name,sql])=>[
    name,restaurantV12Handler({
      channel:'test',testCatalogueV14:true,now:()=>now,
      authorize:async ()=>({user:'bench',scope:'helpeat:test',organization:null}),
      catalogue:async (_org,locale)=>(await source(sql,locale)).catalogue,
      providerKey:()=> 'local-mock',
      reserve:async ()=>({state:'ok',result:replays.get(current.id)}),
      finish:async ()=>{ throw Error('Unexpected cache write') },
      http:async ()=>{ providerCalls++; throw Error('Network disabled') },
    }),
  ]))
  let current=cases[0]
  const server = createServer(async (req,res)=>{
    try {
      const chunks=[]
      for await (const chunk of req) chunks.push(chunk)
      const response=await handlers.get(req.url?.slice(1) ?? '')!(new Request('http://localhost/outing',{
        method:'POST',body:Buffer.concat(chunks),
      }))
      res.writeHead(response.status,Object.fromEntries(response.headers))
      res.end(Buffer.from(await response.arrayBuffer()))
    } catch {
      res.writeHead(500).end()
    }
  })
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  const address=server.address()
  assert.ok(address && typeof address!=='string')
  const request = async (side:string) => {
    const reply = await fetch(`http://127.0.0.1:${address.port}/${side}`,{
      method:'POST',body:JSON.stringify({...criteria,client:'helpeat',wish:current.wish,party:current.party}),
    })
    assert.equal(reply.status,200)
    const body=await reply.json()
    assert.equal(body.source,'cache')
    return body
  }
  const api = {before:[] as number[],after:[] as number[]}
  const sql = {before:[] as number[],after:[] as number[]}
  try {
    for (const [index,scenario] of cases.entries()) {
      current=scenario
      const timing=async (side:'before'|'after')=>{
        const {value,ms:runtime}=await measure(()=>request(side))
        api[side].push(runtime)
        return value
      }
      const first=index%2 ? 'after' : 'before', second=first==='before' ? 'after' : 'before'
      assert.deepEqual(await timing(first),await timing(second))
      for (const side of [first,second] as const) {
        const statement=side==='before' ? old : fast
        const {rows}=await db.query<{'QUERY PLAN':{'Execution Time':number}[]}>(
          'explain (analyze,format json) '+statement,['vi'])
        sql[side].push(rows[0]['QUERY PLAN'][0]['Execution Time'])
      }
    }
  } finally {
    await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()))
  }
  assert.equal(providerCalls,0)

  for (const role of ['anon','authenticated','service_role']) {
    await db.exec('set role '+role)
    await assert.rejects(db.query('select * from private.helpeat_outing_rows'),/permission denied/)
    await assert.rejects(db.query('select private.helpeat_outing_refresh()'),/permission denied/)
    if (role==='service_role') assert.equal((await source(fast)).projected,true)
    else await assert.rejects(source(fast),/permission denied/)
    await db.exec('reset role')
  }
  const a=after.catalogue.restaurants.find(r=>r.reportSheets?.length && r.homeReviewCount && r.menuCleanupPilot)!
  assert.ok(a)
  await db.query("update public.reviews set note='unrelated' where establishment_id=$1",[a.id])
  assert.equal(await refresh(),0)
  assert.equal((await source(fast)).revision,after.revision)
  await db.query("update public.reviews set rating=1 where establishment_id=$1",[a.id])
  await db.query("update private.menu_dish_ai_runs set result=jsonb_set(result,'{publishedMenu,vi}', '[\"Món thử nghiệm cập nhật\"]') where id=$1",[a.id])
  await db.query("update private.google_place_profiles set profile=jsonb_set(profile,'{hours}', '{\"source\":\"test\"}') where establishment_id=$1",[a.id])
  await db.query("update public.restaurant_recommendation_sheets set stale=true,stale_reason='CORPUS_CHANGED' where establishment_id=$1",[a.id])
  assert.deepEqual(await source(fast),{catalogue:(await source(old)).catalogue,projected:false,revision:null})
  const incremental=await measure(()=>refresh())
  assert.equal(incremental.value,1)
  const revised=await source(fast)
  assert.equal(Number(revised.revision),Number(after.revision)+1)
  assert.deepEqual(revised.catalogue,(await source(old)).catalogue)
  const changedVenue=revised.catalogue.restaurants.find(r=>r.id===a.id)!
  assert.equal(changedVenue.homeScore,1)
  assert.deepEqual(changedVenue.menuCleanupPilot?.vi,['Món thử nghiệm cập nhật'])
  assert.deepEqual(changedVenue.hours,{source:'test'})
  assert.ok(changedVenue.reportSheets?.length)
  await db.query("update public.current_report_publications set stale=true,stale_reason='OTHER' where establishment_id=$1",[a.id])
  assert.equal(await refresh(),1)
  assert.deepEqual((await source(fast)).catalogue.restaurants.find(r=>r.id===a.id)?.reportSheets,[])
  await db.query('update public.establishments set active=false where id=$1',[a.id])
  assert.equal(await refresh(),1)
  assert.deepEqual((await source(fast)).catalogue,(await source(old)).catalogue)
  await db.query("insert into private.dish_names(name,key,aliases) values('Terme test','terme test','{}')")
  await refresh()
  assert.deepEqual((await source(fast)).catalogue,(await source(old)).catalogue)
  const afterRemove=await source(fast)
  assert.equal(afterRemove.catalogue.restaurants.some(r=>r.id===a.id),false)
  assert.ok(afterRemove.catalogue.dishTerms.some(term=>term.name==='Terme test'))
  assert.equal(await refresh(true),0)
  assert.equal((await source(fast)).revision,afterRemove.revision)
  await db.exec('truncate public.reviews')
  assert.equal((await source(fast)).projected,false)
  await refresh()
  assert.deepEqual((await source(fast)).catalogue,(await source(old)).catalogue)

  writeFileSync(outputPath,JSON.stringify({
    snapshot:archive.snapshot,model:'gpt-6.1-terra',effort:'medium',paid_calls:0,
    catalogue:{restaurant_count:after.catalogue.restaurants.length,term_count:after.catalogue.dishTerms.length,
      json_bytes:Buffer.byteLength(JSON.stringify(after.catalogue)),identical_vi:true,identical_fr:true},
    isolated:{sql:{before:distribution(sql.before),after:distribution(sql.after)},
      http:{before:distribution(api.before),after:distribution(api.after)},build_ms:ms(build.ms),
      unit_refresh_ms:ms(incremental.ms),unit_refresh_count:incremental.value},
    checks:{same_source_snapshot:true,exact_sql_before_after:true,provider_payload:true,cached_api:true,
      role_access:true,incremental_updates:true,dirty_fallback:true,stable_revision:true,
      retention_changed_report:true,invalidated_report_removed:true,restaurant_removed:true,terms_rebuilt:true,
      bulk_truncate_rebuilt:true},
    replays:regression,
  },null,2)+'\n')
} finally { await db.close() }
