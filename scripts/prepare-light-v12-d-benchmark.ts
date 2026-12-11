import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getEncoding } from 'js-tiktoken'
import { prepare, providerRequest, readSearch, results, validatedChoices, type Catalogue, type PreparedV12 } from '../supabase/functions/_shared/restaurant-light-v12.ts'
import { projectLightV12D, type MenuPublicationD } from '../supabase/functions/_shared/restaurant-light-v12-d.ts'

// This command only creates local payloads. It has no provider or credential path.
const [snapshotPath, privateDirectory, summaryPath, protocol] = process.argv.slice(2)
if (!snapshotPath || !privateDirectory || !summaryPath) {
  throw Error('Usage: node scripts/prepare-light-v12-d-benchmark.ts <frozen snapshot> <private payload directory> <summary JSON> [real]')
}
assert.ok(!protocol || protocol==='real')
const snapshotBytes = readFileSync(snapshotPath)
const sha = (value:string|Uint8Array) => createHash('sha256').update(value).digest('hex')
const snapshotHash = sha(snapshotBytes)
const comparison = JSON.parse(readFileSync(new URL('../docs/light-v12-d/comparaison.json',import.meta.url),'utf8'))
assert.equal(snapshotHash,comparison.snapshot.sha256,'Use the snapshot of the audited C/D pair')
const frozen = JSON.parse(snapshotBytes.toString('utf8').replace(/^\uFEFF/, '')).rows[0] as {
  catalogue:Catalogue; evidence:MenuPublicationD[]; observed_at:string; read_only:string; catalogue_revision:number
}
assert.equal(frozen.read_only,'on')
const projected = projectLightV12D(frozen.catalogue,frozen.evidence)
const encoder = getEncoding('o200k_base')
const json = (value:unknown) => JSON.stringify(value)
const write = (path:string,value:unknown) => writeFileSync(path,JSON.stringify(value,null,2)+'\n')
const clock = new Date('2026-12-11T11:00:00Z')
const context = {client:'helpeat',party:2,mode:'zone',zone:'Nha Trang',moment:'custom',visitDateTime:'2026-12-11T19:00'}
const profiles = protocol==='real' ? [
  {wish:'Hải sản tươi',purpose:'Confirmed seafood specialists'},
  {wish:'Tôm nướng',purpose:'Documented grilled prawns at specialist and generalist venues'},
  {wish:'Pizza',purpose:'Documented pizza menus and relevant alternatives'},
  {wish:'Nhà hàng chay',purpose:'Confirmed vegetarian specialization'},
  {wish:'Nhà hàng yên tĩnh',purpose:'Non-culinary control with a quiet venue preference'},
] : [
  {wish:'Hải sản tươi', purpose:'Specialist confirmed, no unrelated alternative'},
  {wish:'Nhà hàng có hải sản, yên tĩnh, có máy lạnh', purpose:'Availability plus quiet seating and air conditioning'},
  {wish:'Tôm nướng', purpose:'Exact preparation, including equivalent names in the menu'},
  {wish:'Pizza', purpose:'Published pizza, distinguish pinsa and pasta'},
  {wish:'yên tĩnh, có máy lạnh', purpose:'Identical control without a culinary criterion'},
]
const providers = (wish:string, locale:'vi'|'fr', party=2) => {
  const search = {...context,wish,locale,party}
  const measurements = [false,true].map(specialtyD=>{
    const start = performance.now()
    const plan = prepare(specialtyD?projected:frozen.catalogue,readSearch(search,true),clock,
      'helpeat','menu_v14',{refined:true,specialtyD})
    return {plan,presel_ms:Number((performance.now()-start).toFixed(3))}
  })
  const plans = measurements.map(({plan})=>plan)
  const requests = plans.map(plan=>{
    const request = providerRequest(plan,'terra','compact_v1')
    return protocol==='real' ? {...request,service_tier:'default'} : request
  })
  return {search,plans,requests,measurements}
}
const referenceResponse = (p:PreparedV12) => {
  const picks = [...p.candidates.filter(c=>c.group==='main').slice(0,p.mainCount),
    ...p.candidates.filter(c=>c.group==='alternative').slice(0,p.altCount)]
  const choices = validatedChoices({choices:picks.map(c=>({
    id:c.id,group:c.group,reason:'Fixture locale',cautions:[],unknown:[],unmet:[],
    dish_refs:c.input.menu.length ? [1] : [],
  }))},p)
  return choices ? results(p,choices,'fixture') : results(p,null,'fixture')
}
const checks = ([
  {wish:'',locale:'vi',party:2},
  {wish:'yên tĩnh, có máy lạnh',locale:'vi',party:2},
  {wish:'quán cho 4 người, có phòng riêng',locale:'vi',party:4},
  {wish:'Restaurant calme avec une terrasse',locale:'fr',party:2},
  {wish:'bonne ambiance, terrasse ouverte',locale:'fr',party:2},
  {wish:'sans fruits de mer, calme',locale:'fr',party:2,exclusion:'seafood'},
  {wish:'quán yên tĩnh, không ăn hải sản',locale:'vi',party:2,exclusion:'seafood'},
  {wish:'không hải sản, yên tĩnh',locale:'vi',party:2,exclusion:'seafood'},
  {wish:'Restaurant calme sans fruits de mer',locale:'fr',party:2,exclusion:'seafood'},
] as const).map(row=>{
  const {plans,requests}=providers(row.wish,row.locale,row.party)
  const requestEqual=json(requests[0])===json(requests[1])
  const rankingEqual=json(plans[0].candidates.map(x=>[x.card.id,x.group]))===json(plans[1].candidates.map(x=>[x.card.id,x.group]))
  const responseEqual=json(referenceResponse(plans[0]))===json(referenceResponse(plans[1]))
  assert.equal(plans[1].dIntent,null,row.wish)
  if ('exclusion' in row) assert.deepEqual(plans[1].dExclusions,[row.exclusion],row.wish)
  else assert.ok(requestEqual && rankingEqual && responseEqual,row.wish)
  return {wish:row.wish,language:row.locale,party:row.party,request_equal:requestEqual,ranking_equal:rankingEqual,
    simulated_response_equal:responseEqual,intent_d:plans[1].dIntent,exclusions_d:plans[1].dExclusions,candidates:plans.map(p=>p.candidates.length)}
})
mkdirSync(privateDirectory,{recursive:true})
const manifest = profiles.map(({wish,purpose},i)=>{
  const {search,plans,requests,measurements} = providers(wish,'vi')
  const [first,second] = requests
  assert.deepEqual([first.model,first.reasoning,first.store,first.max_output_tokens],
    [second.model,second.reasoning,second.store,second.max_output_tokens])
  assert.equal(first.model,'gpt-6.1-terra')
  assert.equal(first.reasoning.effort,'medium')
  const pair = i+1
  assert.ok(plans.every(plan=>plan.candidates.length>0 && plan.candidates.length<=20),wish)
  const order = i%2===0 ? ['C','D'] as const : ['D','C'] as const
  return {pair,wish,purpose,request_context:search,request_context_sha256:sha(json(search)),order,
    payload_equal:json(first)===json(second), variants:requests.map((request,j)=>{
      const variant = j===0?'C':'D'
      const text = json(request)
      const filename = pair+'-'+variant+'.json'
      writeFileSync(join(privateDirectory,filename),text)
      return {variant,filename,request_sha256:sha(text),request_bytes:Buffer.byteLength(text),
        input_tokens_estimated:encoder.encode(request.input).length+encoder.encode(request.instructions).length
          +encoder.encode(json(request.text)).length,
        ...(protocol==='real' ? {presel_ms:measurements[j].presel_ms} : {}),
        candidates:plans[j].candidates.map(c=>c.card.name),output_tokens_max:request.max_output_tokens}
    })}
})
assert.equal(manifest.flatMap(row=>row.variants).length,10)
assert.equal(manifest.at(-1)?.payload_equal,true)
const all = manifest.flatMap(row=>row.variants)
const sum = (field:'input_tokens_estimated'|'output_tokens_max') => all.reduce((n,r)=>n+r[field],0)
const summary = {snapshot_sha256:snapshotHash,observed_at:frozen.observed_at,revision:frozen.catalogue_revision,
  prepared_calls:all.length,executed_calls:0,model:'gpt-6.1-terra',reasoning:'medium',clock_utc:clock.toISOString(),
  estimated_input_tokens:sum('input_tokens_estimated'),maximum_output_tokens:sum('output_tokens_max'),
  no_cuisine:checks,cases:manifest}
write(summaryPath,summary)
write(join(privateDirectory,'manifest.json'),summary)
console.log(json({pairs:manifest.length,prepared:all.length,paid:0,input:summary.estimated_input_tokens,
  max_output:summary.maximum_output_tokens,checks:checks.map(c=>[c.wish,c.candidates,c.request_equal])}))
