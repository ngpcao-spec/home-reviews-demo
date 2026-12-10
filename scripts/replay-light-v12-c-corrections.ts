import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { prepare, providerRequest, readSearch, type Catalogue } from '../supabase/functions/_shared/restaurant-light-v12.ts'
import { culinaryWords } from '../supabase/functions/_shared/restaurant-light-v12-v14-menu.ts'

const [auditDir, campaignSnapshot, destination] = process.argv.slice(2)
if (!auditDir || !campaignSnapshot || !destination) {
  throw Error('Usage: node scripts/replay-light-v12-c-corrections.ts <audit directory> <C snapshot> <result JSON>')
}
const readJson = (file: string | URL) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
const sha256 = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
const archive = readJson(new URL('../docs/light-v12-v14/configuration-c.json', import.meta.url))
const snapshotBytes = readFileSync(campaignSnapshot)
assert.equal(sha256(snapshotBytes), archive.snapshot.sha256)
const campaign = readJson(campaignSnapshot).rows[0] as {catalogue: Catalogue; observed_at: string}
const audit = readJson(join(auditDir, 'a42-output.json'))
const historical = readJson(join(auditDir, 'a42-meta.json')).original.search as {candidate_ids:string[]; recommended_ids:string[]}
const auditCatalogue: Catalogue = {
  restaurants: Array.from({ length: 13 }, (_, index) => readJson(join(auditDir, `a42-venues-${String(index).padStart(2,'0')}.json`))).flat(),
  dishTerms: readJson(join(auditDir, 'a42-terms.json')),
}
const auditSha = sha256(JSON.stringify(auditCatalogue))
assert.equal(auditSha, audit.snapshot.sha256)
const fold = (wish: string) => wish.normalize('NFD').replace(/\p{M}/gu,'').replace(/[đĐ]/g,letter=>letter==='đ'?'d':'D')
const run = (catalogue: Catalogue, input: object, now: Date, accentSensitive: boolean) => {
  const prepared = prepare(catalogue,readSearch(input,true),now,'helpeat','menu_v14',{refined:true,accentSensitive})
  const request = providerRequest(prepared,'terra','compact_v1')
  assert.equal(request.reasoning.effort,'medium')
  assert.ok(prepared.candidates.length<=20)
  return {prepared,request}
}
type Replay = ReturnType<typeof run>
const describe = ({prepared,request}: Replay) => ({
  visit:prepared.visit.display, main:prepared.mainCount, alternatives:prepared.altCount,
  payload_bytes:Buffer.byteLength(JSON.stringify(request)),
  candidates:prepared.candidates.map(c=>({name:c.card.name,opening:c.card.opening,group:c.group,tier:c.foodTier,
    menu_count:c.input.menu.length,has_report:Boolean(c.input.report)})),
})
const diff = (old: Replay, updated: Replay) => {
  const before = old.prepared, after = updated.prepared
  const afterIds = new Set(after.candidates.map(c=>c.card.id))
  const beforeCandidates = new Map(before.candidates.map(c=>[c.card.id,c]))
  let common = 0
  const restored: {restaurant: string; labels: string[]}[] = []
  for (const candidate of after.candidates) {
    const previous = beforeCandidates.get(candidate.card.id)
    if (!previous) continue
    common++
    assert.deepEqual(candidate.input.report,previous.input.report)
    assert.deepEqual(candidate.input.review_rating,previous.input.review_rating)
    assert.equal(candidate.card.opening,previous.card.opening)
    const menu = new Set(candidate.input.menu)
    assert.ok(previous.input.menu.every(label=>menu.has(label)),`Menu label missing for ${candidate.card.name}`)
    const labels = candidate.input.menu.filter(label=>!previous.input.menu.includes(label))
    if (labels.length) restored.push({restaurant:candidate.card.name,labels})
  }
  return {common,removed:before.candidates.filter(c=>!afterIds.has(c.card.id)).map(c=>c.card.name),
    added:after.candidates.filter(c=>!beforeCandidates.has(c.card.id)).map(c=>c.card.name),restored}
}
const candidateEvidenceChange = (old:Replay, updated:Replay) => {
  const before = old.prepared
  const after = updated.prepared
  const oldEvidence = new Map(before.foodMatches?.map(match=>[match.id,match.evidence]))
  const newEvidence = new Map(after.foodMatches?.map(match=>[match.id,match.evidence]))
  const picked = new Map([...before.candidates,...after.candidates].map(candidate=>[candidate.card.id,candidate.card.name]))
  return [...picked].flatMap(([id,name])=>{
    const previous = oldEvidence.get(id)
    const current = newEvidence.get(id)
    const previousKeys = new Set(previous?.menu.map(culinaryWords))
    const currentKeys = new Set(current?.menu.map(culinaryWords))
    const removed = previous?.menu.filter(label=>!currentKeys.has(culinaryWords(label))) ?? []
    const added = current?.menu.filter(label=>!previousKeys.has(culinaryWords(label))) ?? []
    return removed.length || added.length ? [{restaurant:name,removed,added}] : []
  })
}
const compare = (catalogue: Catalogue, input: {wish: string}, now: Date, history?:typeof historical) => {
  const previous = run(catalogue,input,now,false)
  const corrected = run(catalogue,input,now,true)
  const unaccented = run(catalogue,{...input,wish:fold(input.wish)},now,true)
  const identities = (replay:Replay) => replay.prepared.candidates.map(c=>[c.card.id,c.foodTier,c.group])
  const sameOrder = JSON.stringify(identities(corrected))===JSON.stringify(identities(unaccented))
  const overlap = (replay:Replay,ids:string[]) => replay.prepared.candidates.filter(c=>ids.includes(c.card.id)).length
  return {before:describe(previous),after:describe(corrected),comparison:diff(previous,corrected),
    changed_menu_evidence:candidateEvidenceChange(previous,corrected),
    unaccented:{query:fold(input.wish),same_order:sameOrder,
      candidate_count:unaccented.prepared.candidates.length,
      ...(!sameOrder ? {comparison:diff(corrected,unaccented),candidates:describe(unaccented).candidates} : {})},
    ...(history ? {historical_overlap:{
      candidates:[overlap(previous,history.candidate_ids),overlap(corrected,history.candidate_ids)],
      recommendations:[overlap(previous,history.recommended_ids),overlap(corrected,history.recommended_ids)],
    }} : {})}
}
const search42 = ['07:00','12:00','19:00'].map((hour,index)=>{
  const dateTime = `2026-12-11T${hour}`
  const result = compare(auditCatalogue,{...audit.assumptions,moment:'custom',dateTime,visitDateTime:dateTime},
    new Date(audit.assumptions.request_time_for_replay),historical)
  assert.deepEqual(result.before.candidates.map(c=>c.name),audit.scenarios[index].candidates.map((c:{name:string})=>c.name))
  return {hour,known_closed_before:audit.scenarios[index].counts.ferme,...result}
})
const validation = archive.scenarios.map((test: {name:string; wish:string; party:number; moment:string; c:{candidates:{name:string}[]}})=>{
  const result = compare(campaign.catalogue,{...archive.criteria,wish:test.wish,party:test.party,
    visitDateTime:test.moment},new Date(campaign.observed_at))
  assert.deepEqual(result.before.candidates.map(c=>c.name),test.c.candidates.map(c=>c.name),test.name)
  return {scenario:test.name,wish:test.wish,...result}
})
writeFileSync(destination,JSON.stringify({
  paid_ai_calls:0,search_42_snapshot:{sha256:auditSha,observed_at:audit.snapshot.observed_at,
    historical_input_available:false,approximate_zone:'Nha Trang',candidates_in_historical_matching_morning:audit.scenarios[0].candidates_in_original},
  validation_snapshot:{sha256:archive.snapshot.sha256,observed_at:campaign.observed_at},search42,validation,
},null,2)+'\n')
