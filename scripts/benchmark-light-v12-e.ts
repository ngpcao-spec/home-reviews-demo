import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getEncoding } from 'js-tiktoken'
import { projectLightV12D, type MenuPublicationD } from '../supabase/functions/_shared/restaurant-light-v12-d.ts'
import { venueReasonE } from '../supabase/functions/_shared/restaurant-light-v12-e.ts'
import { privateReportText } from '../supabase/functions/_shared/recommendation-report-facts.ts'
import { prepare, projectCriteriaE, providerRequest, readSearch, results, validatedChoices, type Catalogue, type PreparedV12 } from '../supabase/functions/_shared/restaurant-light-v12.ts'

const [mode, snapshotPath, directory, destination] = process.argv.slice(2)
assert.ok(['prepare','review'].includes(mode) && snapshotPath && directory && (mode==='prepare' || destination))
const elapsed = (start:number) => Number((performance.now()-start).toFixed(2))
const sha = (value:string|Buffer) => createHash('sha256').update(value).digest('hex')
const json = (value:unknown) => JSON.stringify(value)
const parse = (text:string) => JSON.parse(text.replace(/^\uFEFF/u,''))
const read = (name:string) => parse(readFileSync(join(directory,name),'utf8'))
const write = (path:string, value:unknown) => writeFileSync(path,JSON.stringify(value,null,2)+'\n')
const started = performance.now()
const bytes = readFileSync(snapshotPath)
const frozen = parse(bytes.toString('utf8')).rows[0] as {
  catalogue:Catalogue;evidence:MenuPublicationD[];observed_at:string;read_only:string;catalogue_source:string
}
const catalogueReadMs = elapsed(started)
assert.equal(frozen.read_only,'on')
const snapshotHash = sha(bytes)
const dStarted = performance.now()
const catalogue = projectLightV12D(frozen.catalogue,frozen.evidence)
const catalogueProjectionMs = elapsed(dStarted)
const eStarted = performance.now()
const projection = projectCriteriaE(catalogue)
const proofProjectionMs = elapsed(eStarted)
const locations = new Map(catalogue.restaurants.map(r=>[r.id,r.name]))
const clock = '2026-12-11T06:36:42Z'
const fixed = {client:'helpeat',locale:'vi',party:2,mode:'zone',zone:'Nha Trang',moment:'custom',visitDateTime:'2026-12-11T19:00'}
const wishes = ['Nhà hàng ấm cúng','Nhà hàng yên tĩnh','Hải sản tươi, không gian ấm cúng','Tôm nướng, nhà hàng yên tĩnh','']
type Variant = 'D'|'E'
const enc = getEncoding('o200k_base')
const provider = (plan:PreparedV12) => ({...providerRequest(plan,'terra','compact_v1'),service_tier:'default'})
const names = (plan:PreparedV12) => plan.candidates.map(c=>locations.get(c.card.id)!)
const planFor = (wish:string,variant:Variant,precalculated:boolean,auditCriteria=false) => prepare(catalogue,
  readSearch({...fixed,wish},true),new Date(clock),'helpeat','menu_v14',
  {refined:true,specialtyD:true,criteriaE:variant==='E',criteriaProjection:precalculated?projection:undefined,auditCriteria})
const plans = wishes.map((wish,index)=>{
  const pair = index+1
  const order:Variant[] = index%2 ? ['E','D'] : ['D','E']
  const variants = order.map(variant=>{
    const times = []
    let plan!:PreparedV12
    for (let attempt=0;attempt<3;attempt++) {
      const begin = performance.now()
      plan = planFor(wish,variant,variant==='E')
      times.push(elapsed(begin))
    }
    const request = provider(plan)
    assert.ok(plan.candidates.length>0 && plan.candidates.length<=20)
    if (variant==='E') assert.deepEqual(request,provider(planFor(wish,'E',false)))
    return {plan,request,meta:{variant,filename:`${pair}-${variant}.json`,request_sha256:sha(json(request)),
      request_bytes:Buffer.byteLength(json(request)),presel_ms:times.sort((a,b)=>a-b)[1],
      input_tokens_estimated:enc.encode(request.input).length+enc.encode(request.instructions).length+enc.encode(json(request.text)).length,
      candidates:names(plan),output_tokens_max:request.max_output_tokens}}
  })
  const audit = planFor(wish,'E',true,true).criteriaAudit!
  const byId = new Map(audit.map(row=>[row.id,row]))
  const e = variants.find(row=>row.meta.variant==='E')!.plan
  const d = variants.find(row=>row.meta.variant==='D')!.plan
  assert.ok(e.candidates.every(c=>c.criteriaEvidence.every(p=>p.strength==='optional'||p.state==='confirmed')))
  const payloadEqual = variants[0].meta.request_sha256===variants[1].meta.request_sha256
  assert.equal(payloadEqual,!wish)
  const removed = d.candidates.filter(c=>!e.candidates.some(f=>f.card.id===c.card.id))
    .map(c=>({restaurant:locations.get(c.card.id),...byId.get(c.card.id)}))
  return {pair,wish,order,variants,byId,removed,payloadEqual}
})
const current = {protocol:'light-v12-de',snapshot_sha256:snapshotHash,observed_at:frozen.observed_at,
  catalogue_source:frozen.catalogue_source,catalogue_read_ms:catalogueReadMs,catalogue_projection_ms:catalogueProjectionMs,
  proof_projection_ms:proofProjectionMs,model:'gpt-6.1-terra',reasoning:'medium',clock_utc:clock,
  cases:plans.map(({pair,wish,order,variants,removed,payloadEqual})=>({pair,wish,order,removed,payload_equal:payloadEqual,
    request_context:{...fixed,wish},variants:variants.map(row=>row.meta)}))}

if (mode==='prepare') {
  assert.ok(!existsSync(join(directory,'manifest.json')))
  mkdirSync(directory,{recursive:true})
  for (const row of plans.flatMap(p=>p.variants)) {
    writeFileSync(join(directory,row.meta.filename),json(row.request),{flag:'wx'})
  }
  write(join(directory,'manifest.json'),current)
  console.log(json(current.cases.map(({wish,variants,removed})=>({wish,variants,removed:removed.map(
    ({restaurant,decision,assessments})=>[restaurant,decision,assessments?.map(p=>[p.feature,p.state])])}))))
} else {
  const manifest = read('manifest.json') as typeof current
  assert.equal(manifest.snapshot_sha256,snapshotHash)
  const budget = read('budget.json')
  const runs = plans.flatMap(({pair,wish,variants,byId,removed,payloadEqual})=>variants.map(({plan,meta})=>{
    const sent = manifest.cases.find(c=>c.pair===pair)!.variants.find(v=>v.variant===meta.variant)!
    assert.equal(sent.request_sha256,meta.request_sha256)
    const id = `${pair}-${meta.variant}`
    const receipt = existsSync(join(directory,'receipts',id+'.json')) ? read('receipts/'+id+'.json') : null
    const attempted = existsSync(join(directory,'receipts',id+'.started'))
    const raw = (()=>{try{return JSON.parse(receipt?.report?.text??'')}catch{return null}})()
    const checked = receipt?.status==='completed' ? validatedChoices(raw,plan) : null
    const result = checked ? results(plan,checked,'ai') : null
    const visible = [...(result?.main??[]),...(result?.alternatives??[])]
    const selections = Array.isArray(raw?.choices)?raw.choices.map((choice:{id?:string;reason?:string;dish_refs?:number[]},index:number)=>{
      const candidate = plan.candidates.find(c=>c.id===choice.id)
      const restaurant = candidate ? locations.get(candidate.card.id)! : null
      const displayed = visible.find(c=>c.id===candidate?.card.id)
      const safe = (text:string) => privateReportText(text,true).text
      const reason = typeof choice.reason==='string' ? restaurant ? venueReasonE(choice.reason,restaurant,safe) : safe(choice.reason) : null
      return {rank:index+1,restaurant,ref:choice.id,group:candidate?.group??null,reason,
        support:candidate?byId.get(candidate.card.id)?.assessments??[]:[],
        reference_cautions:candidate?.input.report?.negative??[],
        raw_dishes:Array.isArray(choice.dish_refs)?choice.dish_refs.map(ref=>({ref,
          label:candidate?.input.menu[ref-1]??null,culinary_match:plan.dCulinary?Boolean(candidate?.preferredDishes.includes(ref)):null})):[],
        displayed:displayed?{dishes:displayed.suggestedDishes,reason:displayed.reason,cautions:displayed.cautions,
          unknown:displayed.unknown,unmet:displayed.unmet}:null}
    }):[]
    const usage = receipt?.usage
    return {id,wish,variant:meta.variant,payload_equal:payloadEqual,attempted,candidate_count:plan.candidates.length,
      candidates:names(plan),recommendation_count:visible.length,validated:checked!==null,removed,diagnostics:selections,
      status:receipt?.status??null,error:receipt?.error??receipt?.error_code??receipt?.incomplete_reason??null,
      catalogue_read_ms:manifest.catalogue_read_ms,presel_ms:sent.presel_ms,ai_ms:receipt?.ai_ms??null,
      edge_ms:receipt?.edge_ms??null,client_ms:receipt?.client_ms??null,
      total_ms:receipt?.client_ms==null?null:Number((manifest.catalogue_read_ms+sent.presel_ms+receipt.client_ms).toFixed(2)),
      input_tokens:usage?.input_tokens??null,cached_input_tokens:usage?.input_tokens_details?.cached_tokens??null,
      cache_write_30m_tokens:usage?.input_tokens_details?.cache_write_tokens_details?.ttl_30m_tokens??null,
      cache_write_12h_tokens:usage?.input_tokens_details?.cache_write_tokens_details?.ttl_12h_tokens??null,
      output_tokens:usage?.output_tokens??null,reasoning_tokens:usage?.output_tokens_details?.reasoning_tokens??null,
      estimated_usd:receipt?.estimated_usd??null,billed_usd:null,budget_check_usd:receipt?.checked_upper_usd??null}
  }))
  write(destination,{model:manifest.model,reasoning:manifest.reasoning,context:fixed,snapshot_sha256:snapshotHash,
    observed_at:frozen.observed_at,precalculations:{catalogue_ms:manifest.catalogue_projection_ms,proofs_ms:manifest.proof_projection_ms},
    application_cache:false,budget,runs})
  console.log(json(runs.map(r=>[r.id,r.status,r.recommendation_count,r.estimated_usd])))
}
