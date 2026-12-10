import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { getEncoding } from 'js-tiktoken'
import { prepare, providerRequest, readSearch, type Catalogue, type PreparedV12 } from '../supabase/functions/_shared/restaurant-light-v12.ts'
import { privateReportText } from '../supabase/functions/_shared/recommendation-report-facts.ts'
import { culinaryWords, v14Menu } from '../supabase/functions/_shared/restaurant-light-v12-v14-menu.ts'

const path = process.argv[2]
if (!path) throw Error('Usage: node scripts/audit-light-v12-v14-adaptive.ts <private snapshot>')
const frozen = JSON.parse(readFileSync(new URL('../docs/light-v12-v14/resultats.json',import.meta.url),'utf8')) as {
  snapshot:{sha256:string; observed_at:string; restaurants:number; normalized_menus:number}
  criteria:Record<string,unknown>
  tokenizer:string
  scenarios:{name:string;wish:string;party:number;at:string;
    v14:{candidates:{name:string;group:string;menu_count:number}[];tokens:{total:number}}}[]
}
const raw = readFileSync(path)
assert.equal(createHash('sha256').update(raw).digest('hex'),frozen.snapshot.sha256)
const { catalogue, observed_at } = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/,'')).rows[0] as {
  catalogue:Catalogue; observed_at:string
}
assert.equal(observed_at,frozen.snapshot.observed_at)
const now = new Date(observed_at)
const venues = new Map(catalogue.restaurants.map(r=>[r.id,r]))
const safeText = (label:string) => privateReportText(label).text.trim()
const encoder = getEncoding('o200k_base')
const count = (value:string) => encoder.encode(value).length
const strategy = {
  a:{},
  evidence_only:{verifyCulinaryEvidence:true},
  sizing_only:{adaptive:true},
  b:{verifyCulinaryEvidence:true,adaptive:true},
}
type Candidate = PreparedV12['candidates'][number]
const describe = (c: Candidate) => ({
  name:c.card.name, group:c.group, tier:c.foodTier, menu_count:c.input.menu.length,
  matched_wishes:c.input.matched_wishes, unknown_wishes:c.input.unknown_wishes, unmet_wishes:c.input.unmet_wishes,
})
function measure(p: PreparedV12) {
  const request = providerRequest(p,'terra','compact_v1')
  assert.equal(request.model,'gpt-6.1-terra')
  assert.equal(request.reasoning.effort,'medium')
  const compact = JSON.parse(request.input)
  const dictionary = compact.d ?? []
  p.candidates.forEach((c,index)=>{
    const item = compact.candidates[index]
    assert.equal(item.i,c.id)
    assert.deepEqual((item.m ?? []).map((x:string|number)=>typeof x==='number'?dictionary[x]:x),c.input.menu)
  })
  const input = count(request.input), prompt = count(request.instructions), schema = count(JSON.stringify(request.text))
  return { radius_km:p.radius, candidate_count:p.candidates.length, direct_matches:p.foodMatches?.length??0,
    reports:p.candidates.filter(c=>c.input.report).length,
    main:p.mainCount, alternatives:p.altCount,
    menu_count:p.candidates.reduce((sum,c)=>sum+c.input.menu.length,0),tokens:input+prompt+schema,
    candidates:p.candidates.map(describe) }
}

const cases = frozen.scenarios.map(s=>{
  const search = readSearch({...frozen.criteria,wish:s.wish,party:s.party})
  const run = (config: typeof strategy.b | typeof strategy.evidence_only | typeof strategy.sizing_only | typeof strategy.a) =>
    prepare(catalogue,search,now,'helpeat','menu_v14',config)
  const a = run(strategy.a), evidenceOnly = run(strategy.evidence_only), sizingOnly = run(strategy.sizing_only), b = run(strategy.b)
  const aMetrics = measure(a), bMetrics = measure(b)
  assert.equal(a.visit.display,s.at)
  assert.equal(aMetrics.tokens,s.v14.tokens.total)
  assert.deepEqual(aMetrics.candidates.map(({name,group,menu_count})=>({name,group,menu_count})),
    s.v14.candidates.map(({name,group,menu_count})=>({name,group,menu_count})))
  assert.ok(b.candidates.length<=20)
  assert.deepEqual([b.mainCount,b.altCount],[evidenceOnly.mainCount,evidenceOnly.altCount])
  assert.equal(b.radius,evidenceOnly.radius)
  for (const c of b.candidates) {
    const control = evidenceOnly.candidates.find(item=>item.card.id===c.card.id)
    assert.ok(control,'Adaptive shortlist candidates come from the same reviewed ordering')
    assert.deepEqual(c.input.menu,control.input.menu)
    assert.deepEqual(c.input.report,control.input.report)
    assert.deepEqual(c.input.review_rating,control.input.review_rating)
  }
  const aIds = new Set(a.candidates.map(c=>c.card.id)), bIds = new Set(b.candidates.map(c=>c.card.id))
  const reviewedDirect = new Set(evidenceOnly.foodMatches?.map(x=>x.id))
  const reviewedCandidates = new Set(evidenceOnly.candidates.map(x=>x.card.id))
  const originalIds = new Set(a.foodMatches?.map(x=>x.id))
  const evidenceLosses = ['Steak','Món chay'].includes(s.name) ? (a.foodMatches??[])
    .filter(item=>!reviewedDirect.has(item.id))
    .map(item=>{
      const venue = venues.get(item.id)!
      const menu = v14Menu(venue,search.locale,safeText)
      const previous = new Set(item.evidence.menu.map(culinaryWords))
      return { name:item.name, tier_before:item.tier, in_a:aIds.has(item.id),
        in_b:b.candidates.find(x=>x.card.id===item.id)?.group??null,
        published_evidence:menu.published.filter(label=>previous.has(culinaryWords(label))),
        alternate_lexical_evidence:item.evidence.menu.filter(label=>!menu.published.some(published=>culinaryWords(published)===culinaryWords(label))).map(safeText),
      }
    }) : []
  const excluded = a.candidates.filter(c=>!bIds.has(c.card.id)).map(c=>({
    ...describe(c),
    reason:reviewedCandidates.has(c.card.id)?'adaptive_size':originalIds.has(c.card.id)&&!reviewedDirect.has(c.card.id)
      ?'culinary_evidence_rejected':'reviewed_order_or_radius',
  }))
  const added = b.candidates.filter(c=>!aIds.has(c.card.id)).map(describe)
  return { name:s.name,wish:s.wish,party:s.party,visit:s.at,a:aMetrics,b:bMetrics,
    comparisons:{ evidence_only:measure(evidenceOnly), sizing_only:measure(sizingOnly) },
    excluded,added, evidence_losses:evidenceLosses,
    saved_tokens:aMetrics.tokens-bMetrics.tokens,
    reduction_percent:Number((100*(aMetrics.tokens-bMetrics.tokens)/aMetrics.tokens).toFixed(2)),
  }
})
const total = cases.reduce((sum,s)=>({
  candidates_a:sum.candidates_a+s.a.candidate_count,candidates_b:sum.candidates_b+s.b.candidate_count,
  tokens_a:sum.tokens_a+s.a.tokens,tokens_b:sum.tokens_b+s.b.tokens,
  tokens_evidence_only:sum.tokens_evidence_only+s.comparisons.evidence_only.tokens,
  tokens_sizing_only:sum.tokens_sizing_only+s.comparisons.sizing_only.tokens,
}),{candidates_a:0,candidates_b:0,tokens_a:0,tokens_b:0,tokens_evidence_only:0,tokens_sizing_only:0})
console.log(JSON.stringify({
  snapshot:frozen.snapshot, tokenizer:frozen.tokenizer, criteria:frozen.criteria,
  model:'gpt-6.1-terra',effort:'medium',format:'compact_v1', paid_calls:0, total,cases,
},null,2))
