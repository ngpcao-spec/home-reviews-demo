import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { getEncoding } from 'js-tiktoken'
import { prepare, providerRequest, readSearch, results, validatedChoices, type Catalogue, type PreparedV12 } from '../supabase/functions/_shared/restaurant-light-v12.ts'
import { privateReportText } from '../supabase/functions/_shared/recommendation-report-facts.ts'
import { v14Menu } from '../supabase/functions/_shared/restaurant-light-v12-v14-menu.ts'
import { cuisineGroups } from '../supabase/functions/_shared/restaurant-light-v12-v14-refined.ts'

const path = process.argv[2]
if (!path) throw Error('Usage: node scripts/audit-light-v12-v14-refined.ts <private snapshot>')
const archived = JSON.parse(readFileSync(new URL('../docs/light-v12-v14/adaptatif.json',import.meta.url),'utf8'))
const bytes = readFileSync(path)
assert.equal(createHash('sha256').update(bytes).digest('hex'),archived.snapshot.sha256)
const { catalogue,observed_at,read_only } = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,'')).rows[0] as {
  catalogue:Catalogue; observed_at:string; read_only:string
}
assert.equal(observed_at,archived.snapshot.observed_at)
assert.equal(read_only,'on')
const now = new Date(observed_at)
const venues = new Map(catalogue.restaurants.map(r=>[r.id,r]))
const tok = getEncoding('o200k_base')
const nb = (value:string) => tok.encode(value).length
type Candidate = PreparedV12['candidates'][number]
const assess = (p:PreparedV12) => {
  const request=providerRequest(p,'terra','compact_v1')
  assert.equal(request.model,'gpt-6.1-terra')
  assert.equal(request.reasoning.effort,'medium')
  const wire=JSON.parse(request.input)
  const dict=wire.d??[]
  let cautionsRestored=0
  const names=p.candidates.map((c:Candidate,index)=>{
    const source=venues.get(c.card.id)!
    const packed=wire.candidates[index]
    assert.equal(packed.i,c.id)
    const mapped=(packed.m??[]).map((ref:string|number)=>typeof ref==='number'?dict[ref]:ref)
    assert.deepEqual(mapped,c.input.menu)
    assert.deepEqual(mapped,v14Menu(source,p.search.locale,label=>privateReportText(label).text.trim()).menu)
    const report=c.input.report
    const points=(xs:NonNullable<typeof report>['negative'])=>xs.map(x=>[x.category,x.text,x.reviews])
    assert.deepEqual(packed.r?.p??[],points(report?.positive??[]))
    assert.deepEqual(packed.r?.n??[],points(report?.negative??[]))
    if (c.input.review_rating) {
      assert.deepEqual(packed.rv,[c.input.review_rating.average,c.input.review_rating.review_count])
    }
    const wish=c.input.wish_cautions
    let restored = [] as string[]
    if (wish) {
      assert.equal(Boolean(packed.wc.l),wish.liveMusic)
      assert.deepEqual(packed.wc.n??[],wish.reviewIndices)
      const simulated={id:c.id,group:c.group,reason:'Simulation locale',cautions:[],unknown:[],unmet:[],dish_refs:[]}
      const checked=validatedChoices({choices:[simulated]},p)
      assert.ok(checked)
      const picks=results(p,checked,'simulation')
      restored=[...picks.main,...picks.alternatives][0].cautions
      assert.equal(restored.length,wish.reviewIndices.length+Number(wish.liveMusic))
      assert.ok(wish.reviewIndices.every((ref:number)=>restored.some(label=>label.includes(report!.negative[ref].text))))
      cautionsRestored+=restored.length
    }
    const culinary=cuisineGroups(source.cuisines??[],c.input.specialties,c.menuStats?.published??[])
    return {name:c.card.name,group:c.group,tier:c.foodTier,menu_count:c.input.menu.length,
      declared_cuisines:source.cuisines??[],culinary_groups:culinary,
      matched_wishes:c.input.matched_wishes,unknown_wishes:c.input.unknown_wishes,unmet_wishes:c.input.unmet_wishes,
      has_report:Boolean(report),rating:c.input.review_rating??null,opening:c.input.opening,
      wish_coverage:c.wishCoverage,alternative_evidence:c.group==='alternative'?c.alternativeEvidence:[],
      live_music_caution:wish?.liveMusic??false,linked_review_cautions:wish?.reviewIndices??[],
      restored_cautions:restored }
  })
  assert.ok(p.candidates.length<=20)
  const input=nb(request.input),prompt=nb(request.instructions),schema=nb(JSON.stringify(request.text))
  return {candidate_count:names.length,main:p.mainCount,alternatives:p.altCount,radius_km:p.radius,
    tokens:input+prompt+schema,input_tokens:input,prompt_tokens:prompt,schema_tokens:schema,
    total_menu_entries:names.reduce((n,x)=>n+x.menu_count,0), reports:names.filter(x=>x.has_report).length,
    culinary_groups:[...new Set(names.flatMap(x=>x.culinary_groups))].sort(),
    declared_cuisines:[...new Set(names.flatMap(x=>x.declared_cuisines))].sort(),
    tested_restored_cautions:cautionsRestored,candidates:names}
}
type ArchivedCase = {name:string;wish:string;party:number;visit:string;b:{tokens:number;candidate_count:number;candidates:{name:string}[]};
  comparisons:{evidence_only:{tokens:number;candidate_count:number;candidates:{name:string}[]}}}
const scenarios = (archived.cases as ArchivedCase[]).map(s=>{
  const search=readSearch({...archived.criteria,wish:s.wish,party:s.party})
  const play=(mode:Parameters<typeof prepare>[5])=>prepare(catalogue,search,now,'helpeat','menu_v14',mode)
  const pa=play({verifyCulinaryEvidence:true}),pb=play({verifyCulinaryEvidence:true,adaptive:true}),pc=play({refined:true})
  const a=assess(pa),b=assess(pb),c=assess(pc)
  assert.equal(a.tokens,s.comparisons.evidence_only.tokens)
  assert.deepEqual(a.candidates.map(t=>t.name),s.comparisons.evidence_only.candidates.map(t=>t.name))
  assert.equal(b.tokens,s.b.tokens)
  assert.deepEqual(b.candidates.map(t=>t.name),s.b.candidates.map(t=>t.name))
  assert.equal(pc.visit.display,s.visit)
  const controlled = new Map([...pa.candidates,...pb.candidates].map(candidate=>[candidate.card.id,candidate]))
  for (const candidate of pc.candidates) {
    const previous=controlled.get(candidate.card.id)
    if (!previous) continue
    assert.deepEqual(candidate.input.menu,previous.input.menu)
    assert.deepEqual(candidate.input.review_rating,previous.input.review_rating)
    assert.deepEqual(candidate.input.report,previous.input.report)
  }
  const before = new Set(pb.candidates.map(candidate=>candidate.card.id))
  const after = new Set(pc.candidates.map(candidate=>candidate.card.id))
  const check = (name:string)=>c.candidates.find(candidate=>candidate.name===name)
  const focus = s.name==='Multicritère'
    ? ["MaXi's",'Nhà hàng Green Home','I Restaurant'].map(name=>check(name)??{name,missing:true})
    : s.name==='Món chay' ? [check('Kerala Palace Authentic Indian Restaurant')??{missing:true}] : []
  const direct = s.name==='Món chay' ? pc.foodMatches?.find(match=>match.name.startsWith('Kerala Palace')) : undefined
  return {name:s.name,wish:s.wish,moment:s.visit,party:s.party,a,b,c,focus,
    kerala_menu_proof:direct?.evidence.menu,
    removed_from_b:pb.candidates.filter(x=>!after.has(x.card.id)).map(x=>x.card.name),
    added_to_c:pc.candidates.filter(x=>!before.has(x.card.id)).map(x=>x.card.name)}
})
const total = Object.fromEntries((['a','b','c'] as const).map(key=>[key,{
  candidates:scenarios.reduce((n,s)=>n+s[key].candidate_count,0),
  tokens:scenarios.reduce((n,s)=>n+s[key].tokens,0),
  menu_entries:scenarios.reduce((n,s)=>n+s[key].total_menu_entries,0),
  reports:scenarios.reduce((n,s)=>n+s[key].reports,0),
}]))
console.log(JSON.stringify({snapshot:archived.snapshot,criteria:archived.criteria,tokenizer:archived.tokenizer,
  model:'gpt-6.1-terra',effort:'medium',paid_calls:0,total,scenarios},null,2))
