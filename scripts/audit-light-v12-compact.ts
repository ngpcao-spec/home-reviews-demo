import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { getEncoding } from 'js-tiktoken'
import { compactProviderInput } from '../supabase/functions/_shared/restaurant-light-v12-compact.ts'
import { prepare, providerRequest, readSearch, results, searchIdentity, type Catalogue } from '../supabase/functions/_shared/restaurant-light-v12.ts'

const path = process.argv[2]
if (!path) throw Error('Usage: node scripts/audit-light-v12-compact.ts <private catalogue snapshot>')
const source = readFileSync(path)
const frozen = JSON.parse(source.toString('utf8').replace(/^\uFEFF/, ''))
const catalogue: Catalogue = frozen.after ?? frozen
assert.ok(catalogue.restaurants.length && catalogue.dishTerms.length)

const now = new Date('2026-12-02T12:29:23.444Z')
// A fixed Nha Trang benchmark point, independent of logged user searches.
const criteria = { party: 2, locale: 'vi', mode: 'gps', origin: {latitude:12.244,longitude:109.193}, moment:'now' }
const tokenizer = getEncoding('o200k_base')
const tokens = (text: string) => tokenizer.encode(text).length
const jsonTokens = (value: unknown) => tokens(JSON.stringify(value))
const words = (text: string) => text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d')
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim()
type Payload = { candidates: Record<string, unknown>[]; fd?: unknown }

function attribution(request: ReturnType<typeof providerRequest>, compact = false) {
  const input = JSON.parse(request.input) as Payload
  const candidateKeys = (keys: string[]) => {
    for (const candidate of input.candidates) for (const key of keys) delete candidate[key]
  }
  const reportKeys = (name: string) => {
    for (const candidate of input.candidates) {
      const report = candidate[compact ? 'r' : 'report'] as Record<string, unknown> | undefined
      if (report) delete report[name]
    }
  }
  // Telescoping deltas account exactly for the measured JSON tokens and assign
  // adjacent-key/separator interactions to the first removed field group.
  let remaining = tokens(request.input)
  const delta = (remove: () => void) => {
    remove()
    const next = jsonTokens(input)
    const difference = remaining - next
    remaining = next
    return difference
  }
  const prompt = tokens(request.instructions)
  const schema = jsonTokens(request.text)
  const menus = delta(() => candidateKeys(compact ? ['m','s'] : ['menu','specialties']))
  const hours = delta(() => candidateKeys(compact ? ['o','w'] : ['opening','scheduled_hours']))
  const scores = delta(() => candidateKeys([compact ? 'sc' : 'scores']))
  const characteristics = delta(() => {
    candidateKeys(compact ? ['t','c','cap','gf','f','rf','y','u','x']
      : ['type','categories','capacity','group_fit','attributes','reported_features','matched_wishes','unknown_wishes','unmet_wishes'])
    delete input.fd
  })
  const positives = delta(() => reportKeys(compact ? 'p' : 'positive'))
  const negatives = delta(() => reportKeys(compact ? 'n' : 'negative'))
  const total = prompt + schema + tokens(request.input)
  assert.equal(total,prompt+schema+menus+hours+scores+characteristics+positives+negatives+remaining)
  return { prompt, menus, hours, scores, characteristics, positives, negatives, metadata:remaining, schema, total,
    json_bytes:Buffer.byteLength(request.input), request_bytes:Buffer.byteLength(JSON.stringify(request)) }
}

const scenarios = ['Hải sản tươi','Bánh mì','Pizza'].map(wish => {
  const p = prepare(catalogue, readSearch({...criteria,wish}), now)
  assert.ok(p.candidates.length > 0 && p.candidates.length <= 20)
  const legacy = providerRequest(p,'terra')
  const presel = results(p,null,'presel')
  const exactCards = structuredClone(p.candidates.map(candidate=>candidate.card))
  const compact = providerRequest(p,'terra','compact_v1')
  const shorter = providerRequest(p,'terra','compact_v1',true)
  assert.deepEqual(compact,{...legacy,input:compact.input})
  const body = compactProviderInput(p)
  const {candidates:_legacy,...context}=JSON.parse(legacy.input)
  const {candidates:_compact,d:_dictionary,fd:_features,keys:_legend,...sameContext}=JSON.parse(compact.input)
  assert.deepEqual(sameContext,context)
  const observations = { positives:0, negatives:0, with_count:0, unknown_count:0 }
  let menuEntries = 0
  let literalMenuMatches = 0
  const uniqueMenuNames = new Set<string>()
  const decode = (list: (number|string)[] | undefined) => (list ?? []).map(value => {
    if (typeof value === 'string') return value
    assert.ok(body.d && value >= 0 && value < body.d.length)
    return body.d[value]
  })
  const decodeFeatures = (packed: {y?:number[];n?:number[];x?:number[]} | undefined) =>
    Object.fromEntries([...(packed?.y ?? []).map(index=>[body.fd![index],true]),
      ...(packed?.n ?? []).map(index=>[body.fd![index],false]),
      ...(packed?.x ?? []).map(index=>[body.fd![index],'conflicted'])])
  const scoreKeys = {global:'g',quality:'q',service:'s',ambiance:'a'} as Record<string,string>
  const fits = {documented:'d',too_small:'s',groups_reported:'r',unknown:'u'} as Record<string,string>
  body.candidates.forEach((wire,index)=>{
    const { input: original, id, group } = p.candidates[index]
    assert.equal(wire.i,id)
    assert.equal(wire.g,group === 'main' ? 'm' : 'a')
    assert.equal(wire.n,original.name)
    assert.equal(wire.t,original.type)
    assert.equal(wire.o,original.opening === 'scheduled_open' ? 'o' : 'u')
    if (wire.o === 'u') assert.equal(wire.w,undefined)
    assert.equal(wire.km,original.distance_km)
    assert.equal(wire.q,({documented:'d',name_hint:'h',not_documented:'u'} as const)[original.culinary_match as 'documented'|'name_hint'|'not_documented'])
    assert.deepEqual(decode(wire.m),original.menu)
    assert.deepEqual(decode(wire.s),original.specialties)
    assert.deepEqual(decode(wire.c),original.categories)
    assert.equal(wire.cap,original.capacity)
    assert.equal(wire.gf,fits[original.group_fit])
    assert.deepEqual(decodeFeatures(wire.f),original.attributes)
    assert.deepEqual(decodeFeatures(wire.rf),original.reported_features)
    assert.deepEqual(wire.y ?? [],original.matched_wishes)
    assert.deepEqual(wire.u ?? [],original.unknown_wishes)
    assert.deepEqual(wire.x ?? [],original.unmet_wishes)
    assert.deepEqual(wire.sc,original.scores && Object.fromEntries(Object.entries(original.scores)
      .map(([name,score])=>[scoreKeys[name], /^\d+(?:\.\d+)?$/.test(String(score)) ? Number(Number(score).toFixed(2)) : score])))
    assert.equal(wire.r?.at,original.report?.analyzed_at)
    assert.equal(wire.r?.fr,original.report?.freshness)
    for (const [bucket, points, encoded] of [
      ['positives',original.report?.positive ?? [],wire.r?.p ?? []],
      ['negatives',original.report?.negative ?? [],wire.r?.n ?? []],
    ] as const) {
      assert.deepEqual(encoded,points.map(({category,text,reviews})=>[category,text,reviews]))
      observations[bucket] += points.length
      for (const point of points) observations[point.reviews == null ? 'unknown_count' : 'with_count']++
    }
    assert.equal(Boolean(wire.r),Boolean(original.report))
    menuEntries += original.menu.length
    for (const name of original.menu) {
      uniqueMenuNames.add(name)
      if (` ${words(name)} `.includes(` ${words(wish)} `)) literalMenuMatches++
    }
  })
  assert.deepEqual(providerRequest(p,'terra'),legacy)
  assert.deepEqual(p.candidates.map(candidate=>candidate.card),exactCards)
  assert.deepEqual(results(p,null,'presel'),presel)
  const full = attribution(legacy)
  const optimized = attribution(compact,true)
  const inputDelta = full.total-optimized.total
  return { wish, candidate_count:p.candidates.length, report_count:p.candidates.filter(c=>c.input.report).length,
    allocation:{main:p.mainCount,alternatives:p.altCount}, radius_km:p.radius,
    observations, menu_entries:menuEntries, distinct_menu_names:uniqueMenuNames.size, dictionary_entries:body.d?.length ?? 0,
    literal_menu_filter_study:{ would_keep:literalMenuMatches,would_drop:menuEntries-literalMenuMatches,applied:false },
    candidates_with_visit_window:body.candidates.filter(c=>c.w).length,
    full, compact:optimized, saved_tokens:inputDelta, reduction_percent:+(100*inputDelta/full.total).toFixed(2),
    concise_prompt_extra_tokens:tokens(shorter.instructions)-tokens(compact.instructions) }
})

// Force a same-catalogue time-only comparison before/after a 15-minute boundary.
const keyOf = async (at: string) => {
  const isolated: Catalogue = {dishTerms:[],restaurants:[{
    id:'synthetic-restaurant',name:'Test',zones:['Nha Trang'],
  }]}
  const p = prepare(isolated,readSearch({...criteria,mode:'zone',zone:'Nha Trang',wish:'Hải sản tươi'}),new Date(at))
  return { context:p.visit.context, key:await searchIdentity(p,'helpeat:dated-reports-v3',providerRequest(p,'terra')) }
}
const early = await keyOf('2026-12-02T10:50:07Z')
const same = await keyOf('2026-12-02T10:52:00Z')
const late = await keyOf('2026-12-02T12:29:23Z')
assert.equal(early.key,same.key)
assert.notEqual(early.key,late.key)

const pricing = {input:1, write_30m:1.25, cached:0.05, output:5}
const expected = scenarios.reduce((sum,s)=>sum+((s.full.total+s.compact.total)*pricing.write_30m + 2*2170*pricing.output)/1e6,0)
const conservative = scenarios.reduce((sum,s)=>sum+((s.full.total+s.compact.total)*1.03*pricing.write_30m + 2*6000*pricing.output)/1e6,0)
console.log(JSON.stringify({
  data: { catalogue_observed_at: frozen.observed_at ?? null,
    sha256:createHash('sha256').update(source).digest('hex'),restaurant_count:catalogue.restaurants.length,
    dish_terms:catalogue.dishTerms.length, visit_at:now.toISOString(), criteria: {...criteria,origin:'fixed benchmark point'} },
  model:'gpt-6.1-terra', reasoning:'high', tokenizer:'o200k_base via js-tiktoken 1.0.21',
  token_source:'local measurements; provider framing is excluded', scenarios,
  cache_replay: { simulated:'now', first_bucket:early.context, same_bucket:same.context, second_bucket:late.context,
    key_unchanged_within_bucket:true, key_changes_between_buckets:true },
  real_test_budget: {calls:6,prices_per_million_usd:pricing,expected_output_tokens_per_call:2170,
    expected_usd:+expected.toFixed(5),conservative_usd:+conservative.toFixed(5),output_cap_per_call:6000,
    input_headroom_percent:3,cache_write_assumption:'every input token billed as a 30-minute cache write'}
},null,2))
