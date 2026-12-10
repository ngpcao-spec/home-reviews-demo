import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { getEncoding } from 'js-tiktoken'
import { prepare, providerRequest, readSearch, type Catalogue, type PreparedV12 } from '../supabase/functions/_shared/restaurant-light-v12.ts'
import { privateReportText } from '../supabase/functions/_shared/recommendation-report-facts.ts'

const [snapshot, deployedModule] = process.argv.slice(2)
if (!snapshot || !deployedModule) throw Error('Usage: node scripts/audit-light-v12-v14.ts <private snapshot> <deployed V12 module>')
const source = readFileSync(snapshot)
const { catalogue, observed_at, read_only } = JSON.parse(source.toString('utf8').replace(/^\uFEFF/, '')).rows[0] as {
  catalogue: Catalogue; observed_at: string; read_only: string
}
assert.equal(read_only, 'on')
const deployed = await import(pathToFileURL(resolve(deployedModule)).href) as Pick<
  typeof import('../supabase/functions/_shared/restaurant-light-v12.ts'), 'prepare' | 'providerRequest' | 'readSearch'
>
const now = new Date(observed_at)
const criteria = { party: 2, locale: 'vi', mode: 'gps', origin: {latitude:12.244,longitude:109.193}, moment: 'dinner' }
const encoder = getEncoding('o200k_base')
const count = (value: string) => encoder.encode(value).length
const jsonTokens = (value: unknown) => count(JSON.stringify(value))
const scenarios = [
  {name:'Hải sản', wish:'Hải sản'},
  {name:'Pizza', wish:'Pizza'},
  {name:'Steak', wish:'Steak'},
  {name:'Món Nhật', wish:'Món Nhật'},
  {name:'Món chay', wish:'Món chay'},
  {name:'Sans catégorie précise', wish:''},
  {name:'Multicritère', wish:'Hải sản tươi, yên tĩnh, phù hợp gia đình, có máy lạnh', party:6},
]

function metrics(request: ReturnType<typeof providerRequest>, compact = false) {
  const data = JSON.parse(request.input) as {candidates:Record<string, unknown>[]}
  const key = compact ? 'm' : 'menu'
  const withoutMenus = {...data, candidates:data.candidates.map(candidate=>{
    const rest = {...candidate}
    delete rest[key]
    return rest
  })}
  const input = count(request.input), prompt = count(request.instructions), schema = jsonTokens(request.text)
  return { total:input+prompt+schema, input, prompt, schema, menu_fields:input-jsonTokens(withoutMenus),
    input_bytes:Buffer.byteLength(request.input) }
}

function details(p: PreparedV12) {
  return {
    radius_km:p.radius,
    available:p.eligibleCount,
    allocation:{main:p.mainCount,alternative:p.altCount},
    reports:p.candidates.filter(c=>c.input.report).length,
    ratings:p.candidates.filter(c=>c.input.review_rating).length,
    positive_points:p.candidates.reduce((sum,c)=>sum+(c.input.report?.positive.length??0),0),
    negative_points:p.candidates.reduce((sum,c)=>sum+(c.input.report?.negative.length??0),0),
    menu_count:p.candidates.reduce((sum,c)=>sum+c.input.menu.length,0),
    candidates:p.candidates.map(c=>({
      name:c.card.name,group:c.group,match:c.input.culinary_match,tier:c.foodTier??null,
      menu_count:c.input.menu.length,
      ...(c.menuStats ? {source:c.menuStats.source, raw_entries:c.menuStats.before, removed:c.menuStats.dropped,
        changed_labels:c.menuStats.changes} : {}),
      has_report:Boolean(c.input.report), rating:c.input.review_rating?.average??null,
      review_count:c.input.review_rating?.review_count??null, distance_km:c.input.distance_km??null,
      matched_wishes:c.input.matched_wishes, unknown_wishes:c.input.unknown_wishes, unmet_wishes:c.input.unmet_wishes,
    })),
  }
}

const compared = scenarios.map(({name,wish,party})=>{
  const params = {...criteria,wish,party:party??criteria.party}
  const before = deployed.prepare(catalogue,deployed.readSearch(params),now)
  const control = prepare(catalogue,readSearch(params),now)
  assert.deepEqual(control.input,before.input,'The compact control must use the actual production payload data')
  const after = prepare(catalogue,readSearch(params),now,'helpeat','menu_v14')
  const previous = deployed.providerRequest(before,'terra')
  const packed = providerRequest(control,'terra','compact_v1')
  const current = providerRequest(after,'terra','compact_v1')
  assert.ok(before.candidates.length<=20 && after.candidates.length<=20)
  assert.ok(after.mainCount<=10 && after.altCount<=10 && after.mainCount+after.altCount<=10)

  const baselineById = new Map(before.candidates.map(c=>[c.card.id,c.input]))
  const venueById = new Map(catalogue.restaurants.map(r=>[r.id,r]))
  const compact = JSON.parse(current.input)
  let shared = 0
  const restored = structuredClone(after)
  for (const c of after.candidates) {
    const old = baselineById.get(c.card.id)
    if (old) {
      shared++
      assert.deepEqual(c.input.report,old.report)
      assert.deepEqual(c.input.review_rating,old.review_rating)
      for (const field of ['opening','distance_km','attributes','reported_features','scheduled_hours','capacity',
        'matched_wishes','unknown_wishes','unmet_wishes'] as const) assert.deepEqual(c.input[field],old[field])
    }
    const compactCandidate = compact.candidates.find((item:{i:string})=>item.i===c.id)
    const dict = compact.d ?? []
    assert.deepEqual((compactCandidate.m ?? []).map((label:string|number)=>typeof label === 'number' ? dict[label] : label),c.input.menu)
    if (c.input.report) {
      const { positive, negative } = c.input.report
      const points = (items:typeof positive)=>items.map(x=>[x.category,x.text,x.reviews])
      assert.deepEqual(compactCandidate.r.p??[],points(positive))
      assert.deepEqual(compactCandidate.r.n??[],points(negative))
    }
    if (c.input.review_rating) assert.deepEqual(compactCandidate.rv,[c.input.review_rating.average,c.input.review_rating.review_count])
  }

  for (const c of restored.candidates) {
    const raw = venueById.get(c.card.id)!
    c.input.menu = [...new Set((raw.menuCleanupPilot?.vi ?? (raw.menu??[]).map(t=>t.name))
      .map(name=>privateReportText(name).text.trim()).filter(Boolean))]
  }
  const currentWithOriginalMenus = providerRequest(restored,'terra','compact_v1')
  const beforeMetrics = metrics(previous), controlMetrics = metrics(packed,true), afterMetrics = metrics(current,true)
  const variantMetrics = metrics(currentWithOriginalMenus,true)
  const beforeDetails = details(before), afterDetails = details(after)
  const originalMenus = restored.candidates.reduce((sum,c)=>sum+c.input.menu.length,0)
  return {name,wish,party:params.party,at:after.visit.display,found:after.foodEvidence,shared_candidates:shared,
    baseline:{...beforeDetails,tokens:beforeMetrics}, compact_control:controlMetrics,
    v14:{...afterDetails,tokens:afterMetrics},
    same_v14_candidates:{menu_entries_before:originalMenus,menu_entries_after:afterDetails.menu_count,
      tokens_before:variantMetrics.total,tokens_after:afterMetrics.total,saved_tokens:variantMetrics.total-afterMetrics.total},
    saved:beforeMetrics.total-afterMetrics.total,
    reduction_percent:Number((100*(beforeMetrics.total-afterMetrics.total)/beforeMetrics.total).toFixed(2)),
  }
})
const snapshotHash = createHash('sha256').update(source).digest('hex')
const baselineHash = createHash('sha256').update(readFileSync(deployedModule)).digest('hex')
const total = compared.reduce((sum,s)=>({before:sum.before+s.baseline.tokens.total,
  control:sum.control+s.compact_control.total,after:sum.after+s.v14.tokens.total,
  localMenus:sum.localMenus+s.same_v14_candidates.saved_tokens}),{before:0,control:0,after:0,localMenus:0})
console.log(JSON.stringify({
  snapshot:{observed_at,sha256:snapshotHash,restaurants:catalogue.restaurants.length,
    normalized_menus:catalogue.restaurants.filter(r=>r.menuCleanupPilot).length,dish_terms:catalogue.dishTerms.length,read_only},
  baseline:{edge_deployment:8,local_module_sha256:baselineHash,format:'full_v5',model:'gpt-6.1-terra',effort:'high'},
  variant:{format:'compact_v1',model:'gpt-6.1-terra',effort:'medium',paid_calls:0},
  tokenizer:'js-tiktoken 1.0.21, o200k_base. Local input, instructions and JSON schema, excluding provider framing.',
  criteria,total,scenarios:compared,
},null,2))
