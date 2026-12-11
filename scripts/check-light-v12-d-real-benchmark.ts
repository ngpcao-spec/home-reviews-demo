import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { prepare, providerRequest, readSearch, results, validatedChoices, type Catalogue } from '../supabase/functions/_shared/restaurant-light-v12.ts'
import { interpretLightV12D, menuMatchesD, projectLightV12D, specialtyD, type MenuPublicationD } from '../supabase/functions/_shared/restaurant-light-v12-d.ts'
import { privateReportText } from '../supabase/functions/_shared/recommendation-report-facts.ts'

const [snapshotPath,directory,destination] = process.argv.slice(2)
assert.ok(snapshotPath && directory && destination)
const sha = (source:string | Buffer)=>createHash('sha256').update(source).digest('hex')
const load = (file:string)=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
const manifest = load(join(directory,'manifest.json')) as {snapshot_sha256:string;clock_utc:string;revision:number;
  observed_at:string;model:string;reasoning:string;cases:{pair:number;wish:string;request_context:unknown;
    payload_equal:boolean;order:('C'|'D')[];variants:{variant:'C'|'D';request_sha256:string;presel_ms:number;
      input_tokens_estimated:number;output_tokens_max:number}[]}[]}
assert.equal(sha(readFileSync(snapshotPath)),manifest.snapshot_sha256)
const snapshot = load(snapshotPath).rows[0] as {catalogue:Catalogue;evidence:MenuPublicationD[]}
const projected = projectLightV12D(snapshot.catalogue,snapshot.evidence)
const byVenue = new Map(projected.restaurants.map(venue=>[venue.id,venue]))
const safe = (value:string)=>privateReportText(value).text.trim()
const list = (value:unknown)=>Array.isArray(value)?value.flatMap(item=>typeof item==='string'?[safe(item)]:[]):[]
const sum = (xs:number[])=>xs.reduce((total,n)=>total+n,0)
const round = (value:number)=>Number(value.toFixed(8))

const runs = manifest.cases.flatMap(row=>row.order.map(variant=>{
  const rawPlan = row.variants.find(t=>t.variant===variant)!
  const plan = prepare(variant==='D'?projected:snapshot.catalogue,readSearch(row.request_context,true),
    new Date(manifest.clock_utc),'helpeat','menu_v14',{refined:true,specialtyD:variant==='D'})
  const provider = {...providerRequest(plan,'terra','compact_v1'),service_tier:'default'}
  assert.equal(sha(JSON.stringify(provider)),rawPlan.request_sha256)
  const id = `${row.pair}-${variant}`
  const receiptPath = join(directory,'receipts',id+'.json')
  const receipt = existsSync(receiptPath)?load(receiptPath):null
  const started = existsSync(join(directory,'receipts',id+'.started'))
  const raw = (()=>{try {return JSON.parse(receipt?.report?.text??'')} catch {return null}})()
  const checked = receipt?.status==='completed' ? validatedChoices(raw,plan) : null
  const delivered = checked?results(plan,checked,'ai'):null
  const deliveredById = new Map([...(delivered?.main??[]),...(delivered?.alternatives??[])].map(r=>[r.id,r]))
  const target = interpretLightV12D(row.wish)
  const cards = plan.candidates.map(c=>{
    const venue = byVenue.get(c.card.id)!
    const relevant = target?menuMatchesD(venue,plan.search.locale,target):[]
    const specialization = target?.kind==='specialist'?specialtyD(venue,target.family).state:null
    return {candidate:c,restaurant:venue.name,relevant,specialization}
  })
  const candidates = cards.map(({candidate,restaurant,relevant,specialization})=>({
    ref:candidate.id,restaurant,group:candidate.group,opening:candidate.card.opening,
    criterion_specialty:specialization,documented_dishes:relevant.map(ref=>candidate.input.menu[ref-1]),
    matched_wishes:candidate.input.matched_wishes,unknown_wishes:candidate.input.unknown_wishes,
    unmet_wishes:candidate.input.unmet_wishes,has_report:!!candidate.input.report,
    matching_review_cautions:candidate.input.wish_cautions?.reviewIndices.map(index=>safe(candidate.input.report!.negative[index].text))??[],
    live_music:candidate.input.wish_cautions?.liveMusic??false,
  }))
  type RawChoice = {id?:string;group?:string;reason?:string;cautions?:unknown;unknown?:unknown;unmet?:unknown;dish_refs?:number[]}
  const rawChoices:RawChoice[] = Array.isArray(raw?.choices)?raw.choices:[]
  const selections = rawChoices.map((choice,index)=>{
    const proof = cards.find(row=>row.candidate.id===choice?.id)
    const candidate = proof?.candidate
    const visible = candidate?deliveredById.get(candidate.card.id):undefined
    const dishes = Array.isArray(choice?.dish_refs)?choice.dish_refs.map(ref=>{
      const name = candidate?.input.menu[ref-1]
      return {ref,name:name??null,in_menu:Boolean(name),matches_culinary_request:target?proof?.relevant.includes(ref)??false:null,
        delivered:Boolean(name && visible?.suggestedDishes?.includes(name))}
    }):[]
    return {rank:index+1,ref:choice?.id??null,restaurant:proof?.restaurant??null,group:choice?.group??null,
      in_candidates:Boolean(proof),criterion_specialty:proof?.specialization??null,
      opening:candidate?.card.opening??null,matched_wishes:candidate?.input.matched_wishes??[],
      confirmed_dish_available:target?Boolean(proof?.relevant.length):null,
      reason:safe(typeof choice?.reason==='string'?choice.reason:''),cautions:list(choice?.cautions),
      unknown:list(choice?.unknown),unmet:list(choice?.unmet),dishes,
      final_reason:visible?.reason??null,final_cautions:visible?.cautions??[],
      final_unknown:visible?.unknown??[],final_unmet:visible?.unmet??[]}
  })
  const usage = receipt?.usage
  const elapsed = receipt?.client_ms??null
  return {id,variant,wish:row.wish,request_sha256:rawPlan.request_sha256,paired_payload_equal:row.payload_equal,
    candidate_count:candidates.length,allocation:{main:plan.mainCount,alternative:plan.altCount},attempt_started:started,
    attempted:receipt?.attempted??null,http:receipt?.http_status??null,provider_http:receipt?.provider_status??null,
    provider_status:receipt?.status??null,provider_model:receipt?.model??null,validated:checked!==null,
    error:receipt?.error??receipt?.error_code??receipt?.incomplete_reason??(started&&!receipt?'missing_receipt':null),
    presel_ms:rawPlan.presel_ms,ia_ms:receipt?.ai_ms??null,edge_ms:receipt?.edge_ms??null,client_ms:elapsed,
    total_ms:elapsed===null?null:Math.round(rawPlan.presel_ms+elapsed),
    input_tokens:usage?.input_tokens??null,output_tokens:usage?.output_tokens??null,
    reasoning_tokens:usage?.output_tokens_details?.reasoning_tokens??null,cached_input_tokens:usage?.input_tokens_details?.cached_tokens??null,
    cache_write_tokens_details:usage?.input_tokens_details?.cache_write_tokens_details??null,
    estimated_usd:receipt?.estimated_usd??null,billed_usd:null,checked_upper_usd:receipt?.checked_upper_usd??null,
    accounted_after_usd:receipt?.accounted_after_usd??null,candidates,selections}
}))

const add = <K extends keyof typeof runs[number]>(rows:typeof runs,key:K)=>sum(rows.flatMap(row=>typeof row[key]==='number'?[row[key] as number]:[]))
const mean = <K extends 'presel_ms'|'ia_ms'|'total_ms'>(rows:typeof runs,key:K)=>{
  const count = rows.filter(row=>row[key]!==null).length
  return count?Number((add(rows,key)/count).toFixed(1)):null
}
const aggregate = (rows:typeof runs)=>({
  attempts:rows.filter(r=>r.attempt_started).length,validated:rows.filter(r=>r.validated).length,
  candidates:add(rows,'candidate_count'),mean_presel_ms:mean(rows,'presel_ms'),mean_ia_ms:mean(rows,'ia_ms'),mean_total_ms:mean(rows,'total_ms'),
  input_tokens:add(rows,'input_tokens'),output_tokens:add(rows,'output_tokens'),reasoning_tokens:add(rows,'reasoning_tokens'),
  cached_input_tokens:add(rows,'cached_input_tokens'),estimated_usd:round(add(rows,'estimated_usd')),
  selections:rows.reduce((count,r)=>count+r.selections.length,0),
  dishes_delivered:sum(rows.flatMap(r=>r.selections.map(s=>s.dishes.filter(d=>d.delivered).length))),
})
const budget = load(join(directory,'budget.json'))
const report = {snapshot:{sha256:manifest.snapshot_sha256,observed_at:manifest.observed_at,revision:manifest.revision},
  model:manifest.model,reasoning:manifest.reasoning,context:{location:'Nha Trang (zone)',party:2,visit:'2026-12-11T19:00',
    timezone:'Asia/Ho_Chi_Minh',language:'vi'},budget,price_source:'https://developers.openai.com/api/docs/models/gpt-6.1-terra',
  request_limit:10,retries:0,results_cache:false,aggregate:{C:aggregate(runs.filter(r=>r.variant==='C')),
    D:aggregate(runs.filter(r=>r.variant==='D')),all:aggregate(runs)},runs}
writeFileSync(destination,JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify(report.aggregate))
