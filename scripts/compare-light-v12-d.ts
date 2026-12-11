import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { getEncoding } from 'js-tiktoken'
import { restaurantV12Handler } from '../supabase/functions/_shared/restaurant-light-v12-api.ts'
import { prepare, providerRequest, readSearch, results, validatedChoices, type Catalogue, type PreparedV12 } from '../supabase/functions/_shared/restaurant-light-v12.ts'
import { projectLightV12D, specialtyD, type MenuPublicationD } from '../supabase/functions/_shared/restaurant-light-v12-d.ts'
import { culinaryKey, culinaryWords } from '../supabase/functions/_shared/restaurant-light-v12-v14-menu.ts'
import { privateReportText } from '../supabase/functions/_shared/recommendation-report-facts.ts'

const [snapshotPath, projectionPath, resultPath] = process.argv.slice(2)
if (!snapshotPath || !projectionPath || !resultPath) throw Error('Usage: node scripts/compare-light-v12-d.ts <private snapshot> <private projection> <comparison JSON>')
const parse = (file:string|URL) => JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
type Captured = {catalogue:Catalogue;evidence:MenuPublicationD[];read_only:string;observed_at:string;catalogue_source:string;catalogue_revision:number|null}
const frozen = parse(snapshotPath).rows[0] as Captured
assert.equal(frozen.read_only,'on')
const clock = new Date('2026-12-10T15:22:10Z')
const archive = parse(new URL('../docs/light-v12-v14/configuration-c.json',import.meta.url))
const archiveRun = parse(new URL('../docs/light-v12-v14/campagne-terra-medium-abc.json',import.meta.url))
const historical = archiveRun.results.filter((row:{variant:string})=>row.variant==='C') as {
  scenario:string;recommendations:{restaurant:string;dishes:{name:string}[]}[];usage:{output_tokens:number}
}[]
assert.equal(historical.length,7)
const namesafe = (name:string) => privateReportText(name).text.trim()
const clean = (value:string) => culinaryKey(namesafe(value))
const bytes = (value:string) => Buffer.byteLength(value,'utf8')
const json = (value:unknown) => JSON.stringify(value)
const enc = getEncoding('o200k_base')
const tokens = (value:string) => enc.encode(value).length
const ms = (n:number) => Number(n.toFixed(2))
const median = (xs:number[]) => ms(xs.toSorted((a,b)=>a-b)[Math.floor(xs.length/2)])
const started = performance.now()
const compiled = projectLightV12D(frozen.catalogue,frozen.evidence)
const projectionMs = ms(performance.now()-started)
const projected = json(compiled)
writeFileSync(projectionPath,projected+'\n')
const restored = parse(projectionPath) as typeof compiled
assert.equal(restored.restaurants.length,frozen.catalogue.restaurants.length)

type Scenario = {label:string;wish:string;body:Record<string,unknown>;now:Date;archive?:typeof historical[number]}
const zone = {client:'helpeat',party:2,locale:'vi',mode:'zone',zone:'Nha Trang',moment:'custom'}
const sourceClock = new Date(archive.snapshot.observed_at)
const cases:Scenario[] = archive.scenarios.map((row:{name:string;wish:string;party:number;moment:string})=>({
  label:row.name,wish:row.wish,now:sourceClock,
  body:{client:'helpeat', ...archive.criteria, wish:row.wish, party:row.party, visitDateTime:row.moment},
  archive:historical.find(x=>x.scenario===row.name),
}))
for (const hour of ['07:00','12:00','19:00']) {
  cases.push({label:'Recherche 42 · '+hour,wish:'Hải sản tươi',now:clock,body:{
    ...zone,wish:'Hải sản tươi',visitDateTime:'2026-12-11T'+hour,
  }})
}
assert.equal(cases.length,10)

const plan = (scenario:Scenario, D:boolean) => prepare(D?restored:frozen.catalogue,
  readSearch(scenario.body,true),scenario.now,'helpeat','menu_v14',{refined:true,specialtyD:D})
const names = (p:PreparedV12) => p.candidates.map(c=>c.card.name)
const provider = (p:PreparedV12) => providerRequest(p,'terra','compact_v1')
const choice = (candidate:PreparedV12['candidates'][number],ref:number[]) => ({
  id:candidate.id,group:candidate.group,reason:'Phù hợp với yêu cầu.',cautions:[],unknown:[],unmet:[],dish_refs:ref,
})
const handled = async (scenario:Scenario,D:boolean,p:PreparedV12) => {
  let localProviderCalls = 0, output = ''
  const request = provider(p)
  const choices = [...p.candidates.filter(c=>c.group==='main').slice(0,p.mainCount),
    ...p.candidates.filter(c=>c.group==='alternative').slice(0,p.altCount)]
    .map(c=>choice(c,p.dIntent ? c.preferredDishes.slice(0,2) : c.preferredDishes.length
      ? c.preferredDishes.slice(0,2) : c.input.menu.slice(0,2).map((_,i)=>i+1)))
  const handler = restaurantV12Handler({
    channel:'test',testCatalogueV14:true,testSpecialtyD:D,model:'terra',providerKey:()=> 'local-fixture',
    now:()=>scenario.now,catalogue:async()=>D?restored:frozen.catalogue,
    authorize:async()=>({user:'test-fixture',organization:null,scope:'isolated-light-v12'}),
    reserve:async()=>({state:'reserved',id:'test-fixture'}),finish:async()=>{},
    http:async (url,init)=>{
      assert.equal(String(url),'https://api.openai.com/v1/responses')
      assert.equal(String(init?.body),json(request))
      localProviderCalls++
      output = json({choices})
      return Response.json({status:'completed',model:'gpt-6.1-terra',output:[{content:[{type:'output_text',text:output}]}]})
    },
  })
  const begin = performance.now()
  const response = await handler(new Request('https://isolated.example.test',{method:'POST',body:json(scenario.body)}))
  assert.equal(response.status,200)
  const body = await response.json()
  const elapsed = performance.now()-begin
  assert.equal(localProviderCalls,Number(p.candidates.length>0))
  assert.equal(body.source,p.candidates.length?'ai':'presel')
  return {elapsed,output}
}

const baselineDishRows = (scenario:Scenario,before:PreparedV12,after:PreparedV12) => {
  const archived = scenario.archive?.recommendations ?? []
  return archived.flatMap(restaurant=>restaurant.dishes.map(({name})=>{
    const c = before.candidates.filter(r=>clean(r.card.name)===clean(restaurant.restaurant))
    const d = after.candidates.filter(r=>clean(r.card.name)===clean(restaurant.restaurant))
    const ref = d[0]?.input.menu.findIndex(label=>clean(label)===clean(name))
    const Dstatus = d.length!==1 ? d.length?'ambiguous_restaurant':'restaurant_not_selected'
      : (ref===undefined||ref<0) ? 'not_in_current_menu' : (() => {
        const checked = validatedChoices({choices:[choice(d[0],[ref+1])]},after)
        // A fallback group can have zero allocation in a capped shortlist;
        // report its eligible reference without fabricating a recommendation.
        if (!checked) return 'not_in_result_allocation'
        const result = results(after,checked,'archived_replay')
        return [...result.main,...result.alternatives].some(r=>r.suggestedDishes?.includes(d[0].input.menu[ref]))
          ? 'kept' : 'off_topic'
      })()
    return {restaurant:restaurant.restaurant,dish:name,C:'archived_verified',
      C_current:c.length===1 && c[0].input.menu.some(value=>clean(value)===clean(name)), D:Dstatus}
  }))
}
const compare = async (scenario:Scenario) => {
  const C = plan(scenario,false), D = plan(scenario,true)
  if (!scenario.wish) assert.deepEqual(provider(D),provider(C),'Discovery request must remain byte-for-byte equal')
  const samples = {C:{presel:[] as number[],total:[] as number[],output:''},D:{presel:[] as number[],total:[] as number[],output:''}}
  for (let iteration=0;iteration<5;iteration++) for (const version of iteration%2===0?['C','D'] as const:['D','C'] as const) {
    const start = performance.now()
    const p = plan(scenario,version==='D')
    samples[version].presel.push(performance.now()-start)
    const measurement = await handled(scenario,version==='D',p)
    samples[version].total.push(measurement.elapsed)
    samples[version].output = measurement.output
  }
  const measure = (p:PreparedV12,version:'C'|'D') => {
    const payload = provider(p)
    const estimatedInput = p.candidates.length ? tokens(payload.instructions)+tokens(payload.input)+tokens(json(payload.text)) : 0
    const output = tokens(samples[version].output)
    return {candidates:p.candidates.map(r=>({restaurant:r.card.name,group:r.group,dishes:r.preferredDishes.map(ref=>r.input.menu[ref-1])})),
      proposed:p.mainCount+p.altCount,presel_ms:median(samples[version].presel),total_simulated_ms:median(samples[version].total),
      provider_request_bytes:p.candidates.length?bytes(json(payload)):0,input_token_estimate:estimatedInput,
      simulated_output_tokens:output,estimated_usd_simulated:(estimatedInput+output*5)/1e6}
  }
  const cIds = new Set(C.candidates.map(c=>c.card.id))
  const dIds = new Set(D.candidates.map(c=>c.card.id))
  return {scenario:scenario.label,query:scenario.wish,time:D.visit.display,intent:D.dIntent,
    C:measure(C,'C'),D:measure(D,'D'),removed:C.candidates.filter(c=>!dIds.has(c.card.id)).map(c=>c.card.name),
    added:D.candidates.filter(c=>!cIds.has(c.card.id)).map(c=>c.card.name),historical_dishes:baselineDishRows(scenario,C,D),
    historical_actual_output_tokens:scenario.archive?.usage?.output_tokens??null}
}

const compared = []
for (const scenario of cases) compared.push(await compare(scenario))
const classification = (pattern:RegExp,family:Parameters<typeof specialtyD>[1]) => restored.restaurants.filter(r=>pattern.test(culinaryWords(r.name)))
  .map(venue=>({restaurant:venue.name,...specialtyD(venue,family)}))
const objectives = {
  seafood_confirm: classification(/mai huong|jj seafood|luong son cang|^i restaurant$|thanh suong/,'seafood'),
  seafood_exclude: classification(/green home|johnny steak|^goen restaurant|nem nuong a long|ghe co ba|banh canh cua .*t n|banh canh tom tit thien an|com nieu thien ly/,'seafood'),
  cam_dong:classification(/cam dong/,'seafood'),
  pizza:classification(/the home pizza|maxi s|pinsa de roma/,'pizza'),
  pinsa:classification(/pinsa de roma/,'pinsa'),
  steak:classification(/johnny steak|maxi s|smoky pit/,'steak'),
  barbecue:classification(/smoky pit/,'barbecue'),
  vegetarian:classification(/kerala palace/,'vegetarian'),
  pho:classification(/pho hat giang/,'pho'),
}
assert.equal(objectives.seafood_confirm.length,5)
assert.ok(objectives.seafood_confirm.every(r=>r.state==='confirmed'))
assert.ok(objectives.seafood_exclude.length>=8 && objectives.seafood_exclude.every(r=>r.state!=='confirmed'))
assert.ok(objectives.cam_dong.some(r=>r.state==='uncertain'))
const optional = [
  'Nhà hàng hải sản','Fruits de mer frais','Tôm nướng','Crevettes grillées','Steakhouse','Bò bít tết','Nhà hàng chay','Món chay',
  'Pizzeria','Restaurant de phở','Phở bò','Pepperoni','Paneer Butter Masala','Pizza aux fruits de mer',
].map(wish=>{
  const example = {label:wish,wish,body:{...zone,wish,locale:/^Fruits|^Crevettes|^Restaurant|^Pizza aux/.test(wish)?'fr':'vi',
    visitDateTime:'2026-12-11T19:00'},now:clock}
  const D = plan(example,true)
  return {query:wish,intent:D.dIntent,restaurants:names(D)}
})
const proofDishes = restored.restaurants.flatMap(venue=>venue.culinaryD.menu.vi.filter(item=>
  /^(?:pepperoni$|paneer butter masala$|phở (?:bắp|gầu) bò$|hamburger chay$)/iu.test(item.label))
  .map(item=>({restaurant:venue.name,label:item.label,families:item.families,variantOf:item.variantOf,
    originals:item.originals?.map(({name,category,row})=>({name,category,row}))})))
const stats = (rows:typeof compared,C:'C'|'D') => ({
  candidates:rows.reduce((n,r)=>n+r[C].candidates.length,0),
  request_bytes:rows.reduce((n,r)=>n+r[C].provider_request_bytes,0),
  input_tokens:rows.reduce((n,r)=>n+r[C].input_token_estimate,0),
  output_tokens_simulated:rows.reduce((n,r)=>n+r[C].simulated_output_tokens,0),
  median_presel_ms:median(rows.map(r=>r[C].presel_ms)),
  median_total_simulated_ms:median(rows.map(r=>r[C].total_simulated_ms)),
  estimated_usd_simulated:rows.reduce((n,r)=>n+r[C].estimated_usd_simulated,0),
})
const historicalDishes = compared.flatMap(r=>r.historical_dishes)
assert.ok(historicalDishes.length>=32)
const projectedOriginals = restored.restaurants.flatMap(r=>r.culinaryD.menu.vi).filter(d=>d.originals?.length).length
const metrics = {C:stats(compared,'C'),D:stats(compared,'D')}
writeFileSync(resultPath,JSON.stringify({snapshot:{observed_at:frozen.observed_at,source:frozen.catalogue_source,
  revision:frozen.catalogue_revision,restaurants:restored.restaurants.length,published_v14:frozen.evidence.length,
  bound_vi_dishes:projectedOriginals,catalogue_bytes_C:bytes(json(frozen.catalogue)),catalogue_bytes_D:bytes(projected),
  precomputation_ms:projectionMs,sha256:createHash('sha256').update(readFileSync(snapshotPath)).digest('hex')},
  provider:{model:'gpt-6.1-terra',reasoning:'medium',paid_calls:0},metrics,objectives,proofDishes,optional,scenarios:compared,
  historical_dishes:{count:historicalDishes.length,counts:Object.fromEntries([...new Set(historicalDishes.map(r=>r.D))]
    .map(status=>[status,historicalDishes.filter(d=>d.D===status).length]))}},null,2)+'\n')
console.log(json({metrics,scenarios:compared.map(r=>[r.scenario,r.C.candidates.length,r.D.candidates.length]),historical_dishes:historicalDishes.length}))
