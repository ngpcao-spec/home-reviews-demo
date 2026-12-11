import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { getEncoding } from 'js-tiktoken'
import { projectLightV12D, type MenuPublicationD } from '../supabase/functions/_shared/restaurant-light-v12-d.ts'
import { assessCriteriaE, criteriaE } from '../supabase/functions/_shared/restaurant-light-v12-e.ts'
import { prepare, projectCriteriaE, providerRequest, readSearch, type Catalogue, type PreparedV12 } from '../supabase/functions/_shared/restaurant-light-v12.ts'

const [sourcePath,resultPath] = process.argv.slice(2)
if (!sourcePath || !resultPath) throw Error('Usage: node scripts/compare-light-v12-e.ts <read-only D snapshot> <results JSON>')
const repeats = 3
const raw = readFileSync(sourcePath)
const source = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/u,'')).rows[0] as {
  catalogue:Catalogue;evidence:MenuPublicationD[];read_only:string;observed_at:string;catalogue_source:string
}
assert.equal(source.read_only,'on')
const catalogue = projectLightV12D(source.catalogue,source.evidence)
const start = performance.now()
const projection = projectCriteriaE(catalogue)
const projectionMs = performance.now()-start
const now = new Date('2026-12-11T06:36:42Z')
const visit = '2026-12-11T19:00'
const encode = getEncoding('o200k_base')
const milliseconds = (value:number) => Number(value.toFixed(2))
const median = (values:number[]) => milliseconds(values.toSorted((a,b)=>a-b)[Math.floor(values.length/2)])
const cases = [
  'Nhà hàng ấm cúng','Nhà hàng yên tĩnh','Nhà hàng lãng mạn','Nhà hàng view biển','Nhà hàng có phòng riêng',
  'Nhà hàng có máy lạnh','Hải sản tươi, không gian ấm cúng','Tôm nướng, nhà hàng yên tĩnh','Không cần máy lạnh',
  'Không muốn nhạc sống','Restaurant chaleureux','Restaurant calme, terrasse si possible','Salle privée obligatoire',
  'Nhà hàng có nhạc sống','Nhạc sống bắt buộc','Pizza','Nhà hàng bất kỳ','',
]
const venueNames = new Map(catalogue.restaurants.map(venue=>[venue.id,venue.name]))
const candidates = (p:PreparedV12) => p.candidates.map(c=>({restaurant:venueNames.get(c.card.id)!,
  id:c.card.id,group:c.group,opening:c.card.opening,proofs:c.criteriaEvidence}))
const payload = (p:PreparedV12) => {
  if (!p.candidates.length) return {bytes:0,tokens:0}
  const request = providerRequest(p,'terra','compact_v1')
  const serialized = JSON.stringify(request)
  return {bytes:Buffer.byteLength(serialized,'utf8'),tokens:encode.encode(request.instructions).length
    +encode.encode(request.input).length+encode.encode(JSON.stringify(request.text)).length}
}
const runs = cases.map(wish=>{
  const search = readSearch({client:'helpeat',party:2,locale:/^(Restaurant|Salle privée)/u.test(wish)?'fr':'vi',mode:'zone',
    zone:'Nha Trang',moment:'custom',visitDateTime:visit,wish},true)
  const variant = (criteriaE:boolean,precalculated:boolean,auditCriteria=false)=>prepare(catalogue,search,now,'helpeat','menu_v14',
    {refined:true,specialtyD:true,criteriaE,criteriaProjection:precalculated?projection:undefined,auditCriteria})
  const d = variant(false,false)
  const e = variant(true,true,true)
  assert.deepEqual(candidates(variant(true,false)),candidates(e))
  const times:number[][] = [[],[],[]]
  const trials = [()=>variant(false,false),()=>variant(true,false),()=>variant(true,true)]
  for (let i=0;i<repeats;i++) for (let j=0;j<trials.length;j++) {
    const mode = (i+j)%trials.length
    const before = performance.now()
    trials[mode]()
    times[mode].push(performance.now()-before)
  }
  const before = candidates(d), after = candidates(e)
  const dOnly = before.filter(c=>!after.some(v=>v.id===c.id))
  const eOnly = after.filter(c=>!before.some(v=>v.id===c.id))
  if (['Nhà hàng có nhạc sống','Nhạc sống bắt buộc'].includes(wish)) {
    assert.ok(after.every(row=>row.proofs.some(p=>p.scheduled && p.state==='confirmed')))
  }
  if (['Nhà hàng bất kỳ','Không cần máy lạnh','Pizza',''].includes(wish)) {
    assert.deepEqual(after.map(c=>[c.id,c.group]),before.map(c=>[c.id,c.group]),wish)
    assert.deepEqual(providerRequest(e,'terra','compact_v1'),providerRequest(d,'terra','compact_v1'),wish)
  }
  return {wish,criteria:e.criteria,d:{candidateCount:before.length,recommendationCeiling:d.mainCount+d.altCount,
    preparationMs:median(times[0]),...payload(d),candidates:before},
  e:{candidateCount:after.length,recommendationCeiling:e.mainCount+e.altCount,preparationMs:median(times[1]),
    projectedPreparationMs:median(times[2]),...payload(e),candidates:after},dOnly,eOnly,audit:e.criteriaAudit}
})
const cozy = criteriaE(cases[0]).values
const main = runs[0]
const assessment = [...projection.venues.entries()].map(([r,x])=>({id:r.id,restaurant:r.name,
  decision:main.audit?.find(a=>a.id===r.id)?.decision,
  ...assessCriteriaE(cozy,x.proofs,'2026-12-11T12:00:00Z',now.toISOString())[0]}))
const result = {
  source:{sha256:createHash('sha256').update(raw).digest('hex'),observedAt:source.observed_at,
    readOnly:source.read_only,catalogueSource:source.catalogue_source,entries:catalogue.restaurants.length,
    venueKeys:new Set(catalogue.restaurants.map(r=>r.placeId??r.id)).size},
  context:{area:'Nha Trang',party:2,visit,timezone:'Asia/Ho_Chi_Minh',clock:now.toISOString(),repeats},
  projectionMs:milliseconds(projectionMs),tokenizer:'o200k_base; instructions + input + response format, excluding protocol overhead',
  assessmentCozy:assessment,runs,
}
writeFileSync(resultPath,JSON.stringify(result,null,2)+'\n')
console.table(runs.map(({wish,d,e})=>({wish,d:d.candidateCount,e:e.candidateCount,dMs:d.preparationMs,eMs:e.preparationMs,
  projectedMs:e.projectedPreparationMs,dBytes:d.bytes,eBytes:e.bytes,dTokens:d.tokens,eTokens:e.tokens})))
