import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { prepare, providerRequest, readSearch, results as outingResults, validatedChoices, type Catalogue } from '../supabase/functions/_shared/restaurant-light-v12.ts'
import { culinaryWords, foodEvidence, hasReviewedVegetarianDish, v14CategoryKey } from '../supabase/functions/_shared/restaurant-light-v12-v14-menu.ts'

const [snapshotPath, run, target] = process.argv.slice(2)
if (!snapshotPath || !run || !target) throw Error('Usage: node scripts/check-light-v12-v14-terra.ts <snapshot> <private run> <output JSON>')
const plan = JSON.parse(readFileSync(join(run,'plan.json'),'utf8'))
const cOnly = plan.tests.every((t:{variant:string})=>t.variant==='C')
assert.equal(plan.tests.length,cOnly?7:14)
const adaptive = JSON.parse(readFileSync(new URL('../docs/light-v12-v14/adaptatif.json',import.meta.url),'utf8'))
const snapshot = readFileSync(snapshotPath)
const sha256 = (value:string|Buffer) => createHash('sha256').update(value).digest('hex')
assert.equal(sha256(snapshot),plan.snapshot.sha256)
assert.equal(sha256(snapshot),adaptive.snapshot.sha256)
const input = JSON.parse(snapshot.toString('utf8').replace(/^\uFEFF/,'')).rows[0] as {catalogue:Catalogue;observed_at:string}
const now = new Date(input.observed_at)
const prices = {input:1,cached_input:0.05,cache_write_30m:1.25,cache_write_12h:2.5,output:5}
const integer = (value:unknown):number|null => typeof value === 'number' && Number.isSafeInteger(value) && value>=0 ? value : null
const opticalProtein = /(?:^|[^\p{L}\p{M}])(?:bò|heo|lợn|gà|vịt|cá|tôm|cua|mực|ghẹ|sò|ốc|hàu|thịt|beef|pork|bacon|ham|parma|chicken|duck|fish|salmon|shrimp|prawn|crab|tuna|lobster|squid|saumon|crevette|homard|thon|viande)(?=$|[^\p{L}\p{M}])/iu
const japanese = {categories:['japanese'],dish:[]}
function scenarioDiet(name:string,label:string) {
  if (name==='Món chay') {
    if (hasReviewedVegetarianDish([label],cOnly)) return 'vegetarian_label'
    if (opticalProtein.test(label.normalize('NFC'))) return 'animal_ingredient_named'
    if (/^(?:mix )?veg\b/.test(culinaryWords(label))) return 'vegetarian_label'
    return 'vegetarian_status_unknown'
  }
  if (name==='Món Nhật') {
    const plain = culinaryWords(label)
    const proof = foodEvidence({},[plain],japanese,key=>v14CategoryKey(key)??culinaryWords(key))
    if (proof.menu.length) return 'japanese_marker'
    return /\b(?:teriyaki|tataki)\b/.test(plain) ? 'japanese_style' : 'no_japanese_marker'
  }
  return null
}
function price(usage:Record<string,unknown>|undefined|null) {
  const totalIn=integer(usage?.input_tokens), totalOut=integer(usage?.output_tokens)
  if (totalIn===null || totalOut===null) return null
  const details=usage?.input_tokens_details as Record<string,unknown>|undefined
  const breakdown=details?.cache_write_tokens_details as Record<string,unknown>|undefined
  const cacheRead=Math.min(totalIn,integer(details?.cached_tokens)??0)
  const written30=Math.min(totalIn-cacheRead,integer(breakdown?.ttl_30m_tokens)??integer(details?.cache_write_tokens)??0)
  const written12=Math.min(totalIn-cacheRead-written30,integer(breakdown?.ttl_12h_tokens)??0)
  const regular=totalIn-cacheRead-written30-written12
  const usd=(regular*prices.input+cacheRead*prices.cached_input+written30*prices.cache_write_30m
    +written12*prices.cache_write_12h+totalOut*prices.output)/1e6
  return { input_tokens:totalIn,output_tokens:totalOut, reasoning_tokens:integer(
    (usage?.output_tokens_details as Record<string,unknown>|undefined)?.reasoning_tokens),
  cached_input_tokens:cacheRead,cache_write_30m_tokens:written30,cache_write_12h_tokens:written12,
  estimated_usd:Number(usd.toFixed(8)) }
}
type TestCase = {id:string;variant:'A'|'B'|'C';scenario:string;wish:string;party:number;
  request_sha256:string;system_prompt_sha256?:string;local_prepare_ms:number;input_token_estimate:number}
const sum = (values:number[]) => values.reduce((a,b)=>a+b,0)
const results = (plan.tests as TestCase[]).map(t=>{
  const search=readSearch({...adaptive.criteria,wish:t.wish,party:t.party})
  const p=prepare(input.catalogue,search,now,'helpeat','menu_v14',{
    verifyCulinaryEvidence:true,adaptive:t.variant==='B',refined:t.variant==='C',
  })
  const request=providerRequest(p,'terra','compact_v1')
  assert.equal(sha256(JSON.stringify(request)),t.request_sha256)
  if (t.system_prompt_sha256) assert.equal(sha256(request.instructions),t.system_prompt_sha256)
  const committed = existsSync(join(run,'receipts',t.id+'.started'))
  const receipt = existsSync(join(run,'receipts',t.id+'.json')) ? JSON.parse(readFileSync(join(run,'receipts',t.id+'.json'),'utf8')) : null
  const raw = (()=> { try {return JSON.parse(receipt?.report?.text??'')} catch {return null} })()
  const checked = receipt?.status==='completed' ? validatedChoices(raw,p) : null
  const assembled = cOnly && checked ? outingResults(p,checked,'ai') : null
  const byVenue = new Map([...(assembled?.main??[]),...(assembled?.alternatives??[])].map(item=>[item.id,item]))
  const byRef = new Map(p.candidates.map(c=>[c.id,c]))
  const compact = JSON.parse(request.input)
  const encoded = new Map<string,(string|number)[]>(compact.candidates.map((c:{i:string;m?:(string|number)[]})=>[c.i,c.m??[]]))
  const rows = (checked??[]).map((choice,index)=>{
    const c=byRef.get(choice.id)!
    const packed=encoded.get(choice.id)!
    const restored = packed.map(label=>typeof label==='number'?compact.d[label]:label)
    assert.deepEqual(restored,c.input.menu)
    const dishes=(choice.dish_refs??[]).map(ref=>{
      const name=restored[ref-1]
      assert.ok(name && c.menuStats?.menu[ref-1]===name)
      return {menu_ref:ref,name,verified_in_menu:true,scenario_label:scenarioDiet(t.scenario,name)}
    })
    const surfaced=byVenue.get(c.card.id)
    const caution=c.input.wish_cautions
    return { rank:index+1, restaurant:c.card.name, candidate_ref:c.id, group:choice.group,
      evidence_tier:c.foodTier, reason:choice.reason, cautions:choice.cautions,
      unknown:choice.unknown, unmet:choice.unmet, dishes,
      ...(cOnly ? {
        result_cautions:surfaced?.cautions??choice.cautions,
        result_unknown:surfaced?.unknown??choice.unknown,
        result_unmet:surfaced?.unmet??choice.unmet,
        preserved_live_music:caution?.liveMusic??false,
        linked_review_cautions:(caution?.reviewIndices??[]).map(ref=>c.input.report!.negative[ref]),
        alternative_evidence:c.group==='alternative'?c.alternativeEvidence:[],
        culinary_groups:c.cuisines,wish_coverage:c.wishCoverage,matched_wishes:c.input.matched_wishes,
      } : {}) }
  })
  return { id:t.id,variant:t.variant,scenario:t.scenario,wish:t.wish,party:t.party,moment:p.visit.display,
    candidate_count:p.candidates.length, menu_count:sum(p.candidates.map(c=>c.input.menu.length)),
    allocation:{main:p.mainCount,alternatives:p.altCount},radius_km:p.radius,request_sha256:t.request_sha256,
    system_prompt_sha256:t.system_prompt_sha256,
    committed,attempted:receipt?.attempted??null,provider_http_status:receipt?.provider_status??null,
    provider_status:receipt?.status??null,provider_model:receipt?.model??null,
    usage:price(receipt?.usage),ai_ms:receipt?.ai_ms??null,edge_ms:receipt?.edge_ms??null,
    total_ms:receipt?.client_ms??null,local_prepare_ms:t.local_prepare_ms,input_token_estimate:t.input_token_estimate,
    error:receipt?.error??receipt?.error_code??receipt?.incomplete_reason??(committed&&!receipt?'receipt_missing':null),
    validated:Boolean(checked),recommendations:rows,candidates:p.candidates.map(c=>({
      ref:c.id,name:c.card.name,group:c.group,tier:c.foodTier,menu_count:c.input.menu.length,reports:Boolean(c.input.report),
      ...(cOnly ? {culinary_groups:c.cuisines,wish_coverage:c.wishCoverage,
        matched_wishes:c.input.matched_wishes,live_music:c.input.wish_cautions?.liveMusic??false} : {}),
    })) }
})
for (const t of results) {
  assert.ok(t.committed,'The local campaign must have accounted for every authorized slot.')
  const selected=t.recommendations
  assert.equal(new Set(selected.map(r=>r.candidate_ref)).size,selected.length)
}
const mean = (items:number[]) => items.length ? Math.round(sum(items)/items.length*1000)/1000 : null
const aggregate = (variant:'A'|'B'|'C')=>{
  const rows=results.filter(t=>t.variant===variant)
  const timed=rows.filter(t=>t.ai_ms!==null && t.total_ms!==null)
  const usage=rows.flatMap(t=>t.usage?[t.usage]:[])
  const recs=rows.flatMap(t=>t.recommendations)
  return {submitted:rows.filter(t=>t.committed).length,validated:rows.filter(t=>t.validated).length,
    candidates:sum(rows.map(t=>t.candidate_count)),recommendations:recs.length,
    verified_menu_references:sum(recs.map(t=>t.dishes.length)),
    input_tokens:sum(usage.map(t=>t.input_tokens)),output_tokens:sum(usage.map(t=>t.output_tokens)),
    reasoning_tokens:sum(usage.flatMap(t=>t.reasoning_tokens??[])),
    cached_input_tokens:sum(usage.map(t=>t.cached_input_tokens)),
    cache_write_30m_tokens:sum(usage.map(t=>t.cache_write_30m_tokens)),
    cache_write_12h_tokens:sum(usage.map(t=>t.cache_write_12h_tokens)),
    total_usd:Number(sum(usage.map(t=>t.estimated_usd)).toFixed(8)),average_ai_ms:mean(timed.map(t=>t.ai_ms)),
    average_edge_ms:mean(timed.map(t=>t.edge_ms)),average_total_ms:mean(timed.map(t=>t.total_ms)),
  }
}
writeFileSync(target, JSON.stringify({snapshot:plan.snapshot, pricing:{usd_per_million:prices,
  source:'https://developers.openai.com/api/docs/models/gpt-6.1-terra'},
  model:'gpt-6.1-terra',effort:'medium',request_cap:cOnly?7:14,retries:0,
  time_basis:{ai_ms:'OpenAI HTTP including reading JSON',edge_ms:'test function from entry to provider response processing',
    total_ms:'client wall time including network to and from the test function and reading its response',
    local_prepare_ms:'offline frozen payload preparation, excluded from the request timing'},
  configurations:cOnly ? {C:'compact, adaptive, confirmed wish coverage and relevant alternatives'}
    : {A:'compact, max 20, reviewed culinary evidence',B:'compact, adaptive, reviewed culinary evidence'},
  aggregates:cOnly ? {C:aggregate('C')} : {A:aggregate('A'),B:aggregate('B')},results},null,2)+'\n')
console.log(JSON.stringify({cases:results.map(t=>[t.id,t.validated,t.recommendations.length,
  t.recommendations.flatMap(x=>x.dishes).length,t.usage?.estimated_usd??null,t.ai_ms]),
  ...(cOnly?{C:aggregate('C')}:{A:aggregate('A'),B:aggregate('B')})}))
