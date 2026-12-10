import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { prepare, providerRequest, readSearch, type Catalogue } from '../supabase/functions/_shared/restaurant-light-v12.ts'

const [snapshot, target, mode = 'AB'] = process.argv.slice(2)
if (!snapshot || !target || !['AB','C'].includes(mode)) {
  throw Error('Usage: node scripts/prepare-light-v12-v14-terra.ts <private snapshot> <private plan> [AB|C]')
}
const comparison = JSON.parse(readFileSync(new URL('../docs/light-v12-v14/adaptatif.json', import.meta.url),'utf8'))
const refined = mode==='C' ? JSON.parse(readFileSync(new URL('../docs/light-v12-v14/configuration-c.json', import.meta.url),'utf8')) : null
if (refined) assert.deepEqual(refined.snapshot,comparison.snapshot)
const source = readFileSync(snapshot)
const sha256 = (value:string|Buffer) => createHash('sha256').update(value).digest('hex')
assert.equal(sha256(source),comparison.snapshot.sha256)
const {catalogue,observed_at,read_only} = JSON.parse(source.toString('utf8').replace(/^\uFEFF/,'')).rows[0] as {
  catalogue:Catalogue; observed_at:string; read_only:string
}
assert.equal(read_only,'on')
assert.equal(observed_at,comparison.snapshot.observed_at)
const now = new Date(observed_at)
const tests = []
for (const [index,scenario] of comparison.cases.entries()) {
  const search = readSearch({...comparison.criteria,wish:scenario.wish,party:scenario.party})
  const profiles = (mode==='C' ? ['C'] : index%2===0 ? ['A','B'] : ['B','A']) as ('A'|'B'|'C')[]
  for (const variant of profiles) {
    const before = performance.now()
    const p = prepare(catalogue,search,now,'helpeat','menu_v14',{
      verifyCulinaryEvidence:true,adaptive:variant==='B',refined:variant==='C',
    })
    const request = providerRequest(p,'terra','compact_v1')
    const serialized = JSON.stringify(request)
    const localMs = performance.now()-before
    const expected = variant==='C' ? refined.scenarios[index].c
      : variant==='A' ? scenario.comparisons.evidence_only : scenario.b
    if (variant==='C') {
      assert.equal(refined.scenarios[index].name,scenario.name)
      assert.deepEqual([p.mainCount,p.altCount],[expected.main,expected.alternatives])
    }
    assert.equal(request.model,'gpt-6.1-terra')
    assert.equal(request.reasoning.effort,'medium')
    assert.equal(p.visit.display,scenario.visit)
    assert.equal(p.candidates.length,expected.candidate_count)
    assert.deepEqual(p.candidates.map(c=>[c.card.name,c.group,c.input.menu.length]),
      expected.candidates.map((c:{name:string;group:string;menu_count:number})=>[c.name,c.group,c.menu_count]))
    const packed = JSON.parse(request.input)
    for (const [i,candidate] of p.candidates.entries()) {
      const fields = packed.candidates[i]
      const decoded = (fields.m??[]).map((ref:string|number)=>typeof ref === 'number' ? packed.d[ref] : ref)
      assert.equal(fields.i,candidate.id)
      assert.deepEqual(decoded,candidate.input.menu)
    }
    tests.push({id:variant+String(index+1),scenario:scenario.name,wish:scenario.wish,party:scenario.party,
      visit:p.visit.display,variant,request,system_prompt_sha256:sha256(request.instructions),
      request_sha256:sha256(serialized),request_bytes:Buffer.byteLength(serialized),
      local_prepare_ms:Math.round(localMs*1000)/1000,input_token_estimate:expected.tokens,
      candidate_count:p.candidates.length,allocation:{main:p.mainCount,alternatives:p.altCount},
      radius_km:p.radius,candidates:p.candidates.map(c=>({ref:c.id,name:c.card.name,group:c.group,tier:c.foodTier,
        distance_km:c.card.distanceKm,review_rating:c.input.review_rating,report:c.input.report,menu:c.input.menu,
        specialties:c.input.specialties,categories:c.input.categories,opening:c.input.opening,
        attributes:c.input.attributes,reported_features:c.input.reported_features,
        matched_wishes:c.input.matched_wishes,unknown_wishes:c.input.unknown_wishes,unmet_wishes:c.input.unmet_wishes})),
    })
  }
  if (mode==='C') continue
  const [left,right] = tests.slice(-2)
  assert.equal(left.request.instructions,right.request.instructions)
  assert.equal(left.radius_km,right.radius_km)
  assert.deepEqual(left.allocation,right.allocation)
  const byName = new Map(left.candidates.map(c=>[c.name,c]))
  for (const c of right.candidates) {
    const current = byName.get(c.name)
    if (current) {
      const {ref:_left,...initial} = current
      const {ref:_right,...subsequent} = c
      void _left
      void _right
      assert.deepEqual(initial,subsequent)
    }
  }
}
const total = mode==='C' ? 7 : 14
assert.equal(tests.length,total)
assert.equal(new Set(tests.map(t=>t.id)).size,total)
writeFileSync(target,JSON.stringify({snapshot:comparison.snapshot, tests},null,2)+'\n',{flag:'wx'})
console.log(JSON.stringify({campaign:total,mode,
  max_request_bytes:Math.max(...tests.map(t=>t.request_bytes)),
  fixtures:tests.map(t=>[t.id,t.candidate_count,t.input_token_estimate])}))
