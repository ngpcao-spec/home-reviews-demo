import { assertMembership, requireUser } from '../_shared/auth.ts'
import { json, preflight } from '../_shared/cors.ts'
import { enforceRateLimit } from '../_shared/rate-limit.ts'
import { historicalRunStatus } from '../_shared/historical-run-status.ts'
import { newHistoricalModel } from '../_shared/historical-model.ts'
import { CONSULTANT_VERSION } from '../_shared/consultant-contract.ts'
import { FIRST_V8_SOURCE,FIRST_V8_ESTABLISHMENT } from '../_shared/historical-v8.ts'
import {FIRST_V9_SOURCE,FIRST_V9_ESTABLISHMENT} from '../_shared/historical-v9-core.ts'
import {FIRST_V10_SOURCE,FIRST_V10_ESTABLISHMENT,FIRST_V10_AUDIT,V10_CONFIG} from '../_shared/historical-v10-core.ts'
import {FIRST_V11_SOURCE,FIRST_V11_ESTABLISHMENT,FIRST_V11_AUDIT,V11_CONFIG} from '../_shared/historical-v11-core.ts'
import {currentHistoricalStatus} from '../_shared/current-report-status.ts'

// This endpoint only enqueues. No provider/AI call and no review pagination.
Deno.serve(async request => {
  const early=preflight(request)
  if(early) return early
  if(request.method!=='POST') return json({error:'METHOD_NOT_ALLOWED'},405)
  try {
    const context=await requireUser(request)
    const body=await request.json()
    if(typeof body.establishment_id!=='string') return json({error:'ESTABLISHMENT_ID_REQUIRED'},400)
    const [{data:e,error:ee},{data:profile,error:pe}]=await Promise.all([
      context.client.from('establishments').select('id,organization_id').eq('id',body.establishment_id).single(),
      context.client.from('profiles').select('preferred_language').eq('user_id',context.user.id).single(),
    ])
    if(ee || !e) return json({error:'ESTABLISHMENT_NOT_FOUND'},404)
    await assertMembership(context.client,context.user.id,e.organization_id,['owner','admin','manager'])
    if(pe || !['fr','vi'].includes(profile?.preferred_language)) return json({error:'PREFERRED_LANGUAGE_REQUIRED'},400)
    if(body.preferred_language && body.preferred_language!==profile.preferred_language) return json({error:'REPORT_LANGUAGE_CHANGED'},409)
    if(body.action==='abandon_failed'){
      if(typeof body.request_id!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.request_id)||body.confirmed!==true)return json({error:'REPORT_RESTART_ACK_REQUIRED'},409)
      const q=await context.admin.from('report_generation_requests').select('id').eq('id',body.request_id).eq('organization_id',e.organization_id).eq('establishment_id',e.id).eq('language',profile.preferred_language).maybeSingle()
      if(q.error||!q.data)return json({error:'FORBIDDEN'},403)
      const r=await context.admin.rpc('abandon_current_report_request',{p_request:body.request_id,p_user:context.user.id,p_acknowledge_uncertain_cost:true})
      if(r.error){const code=['FORBIDDEN','REPORT_ABANDON_NOT_ALLOWED','REPORT_RESTART_ACK_REQUIRED'].find(c=>r.error.message.includes(c))??'REPORT_ABANDON_FAILED';return json({error:code},code==='FORBIDDEN'?403:409)}
      return json(r.data)
    }
    if(body.action==='capability'){
      const c=await context.client.from('report_pipeline_settings').select('engine,updated_at').eq('id',true).single();if(c.error)throw Error('REPORT_ROUTING_UNAVAILABLE');
      return json({routing:c.data,v2:'jev-short-sol-compact-v2',provider_calls:0});
    }
    if(body.action!==undefined)return json({error:'REPORT_ACTION_INVALID'},400)
    // Older clients may still send continuation calls: they become read-only.
    if(body.generation_id) {
      const {data:run,error}=await context.admin.from('historical_report_runs').select('*').eq('organization_id',e.organization_id)
        .eq('establishment_id',e.id).eq('language',profile.preferred_language).eq('generation_id',body.generation_id).maybeSingle()
      if(error) throw new Error('REPORT_RUN_READ_FAILED')
      if(!run) return json({error:'REPORT_GENERATION_CHANGED'},409)
      const projection=await currentHistoricalStatus(context.admin,run);
      if('engine' in projection&&projection.engine==='jev_sol_v2')return json({pending:['queued','running','retry'].includes(run.status),run:projection});
      if(run.status==='completed') {
        const {data:report,error:re}=await context.client.from('historical_establishment_reports').select('*').eq('establishment_id',e.id).eq('preferred_language',profile.preferred_language).maybeSingle()
        if(re) throw new Error('REPORT_READ_FAILED')
        return json({report,run:historicalRunStatus(run)})
      }
      return json({pending:['queued','running','retry'].includes(run.status),...historicalRunStatus(run),run:historicalRunStatus(run)})
    }
    enforceRateLimit('historical-enqueue:'+context.user.id,30,60_000)
    if([body.first_v7,body.first_v8,body.first_v9,body.first_v10,body.first_v11].filter(v=>v===true).length>1)return json({error:'REPORT_VERSION_INVALID'},400)
    if(body.first_v11===true){
      if(e.id!==FIRST_V11_ESTABLISHMENT)return json({error:'REPORT_V11_SOURCE_REQUIRED'},409)
      if(!Deno.env.get('TYPESAFE_API_KEY')?.trim())return json({error:'JEV_NOT_CONFIGURED'},409)
      const rate=(key:string,fallback:number)=>{const value=Number(Deno.env.get(key)??fallback);return Number.isFinite(value)&&value>=0?value:fallback}
      const {data:run,error}=await context.admin.rpc('enqueue_first_v11_report',{p_establishment_id:e.id,p_organization_id:e.organization_id,p_user_id:context.user.id,p_language:profile.preferred_language,p_source_generation_id:FIRST_V11_SOURCE,p_audit_id:FIRST_V11_AUDIT,p_config:V11_CONFIG,p_rates:{jev_input:rate('JEV_INPUT_USD_PER_MILLION',.042),sol_input:rate('SOL_INPUT_USD_PER_MILLION',2),sol_output:rate('SOL_OUTPUT_USD_PER_MILLION',10)}})
      if(error||!run){const code=['REPORT_OTHER_VERSION_RUNNING','REPORT_V11_SOURCE_REQUIRED','REPORT_V11_AUDIT_REQUIRED','REPORT_V11_COMPARISON_REQUIRED','REPORT_V11_CONFIG_INVALID','FORBIDDEN'].find(code=>error?.message.includes(code));return json({error:code??'REPORT_ENQUEUE_FAILED'},code==='FORBIDDEN'?403:code?409:500)}
      return json({pending:run.status!=='completed',run:historicalRunStatus(run)},run.status==='completed'?200:202)
    }
    if(body.first_v10===true){
      if(e.id!==FIRST_V10_ESTABLISHMENT)return json({error:'REPORT_V10_SOURCE_REQUIRED'},409)
      if(!Deno.env.get('TYPESAFE_API_KEY')?.trim())return json({error:'JEV_NOT_CONFIGURED'},409)
      const rate=(key:string,fallback:number)=>{const value=Number(Deno.env.get(key)??fallback);return Number.isFinite(value)&&value>=0?value:fallback}
      const {data:run,error}=await context.admin.rpc('enqueue_first_v10_report',{p_establishment_id:e.id,p_organization_id:e.organization_id,p_user_id:context.user.id,p_language:profile.preferred_language,p_source_generation_id:FIRST_V10_SOURCE,p_audit_id:FIRST_V10_AUDIT,p_config:V10_CONFIG,p_rates:{jev_input:rate('JEV_INPUT_USD_PER_MILLION',.042),sol_input:rate('SOL_INPUT_USD_PER_MILLION',2),sol_output:rate('SOL_OUTPUT_USD_PER_MILLION',10)}})
      if(error||!run){const code=['REPORT_OTHER_VERSION_RUNNING','REPORT_V10_SOURCE_REQUIRED','REPORT_V10_AUDIT_REQUIRED','REPORT_V10_CONFIG_INVALID','FORBIDDEN'].find(code=>error?.message.includes(code));return json({error:code??'REPORT_ENQUEUE_FAILED'},code==='FORBIDDEN'?403:code?409:500)}
      return json({pending:run.status!=='completed',run:historicalRunStatus(run)},run.status==='completed'?200:202)
    }
    if(body.first_v9===true){
      if(body.first_v7===true||body.first_v8===true)return json({error:'REPORT_VERSION_INVALID'},400)
      if(e.id!==FIRST_V9_ESTABLISHMENT)return json({error:'REPORT_V9_SOURCE_REQUIRED'},409)
      if(!Deno.env.get('TYPESAFE_API_KEY')?.trim())return json({error:'JEV_NOT_CONFIGURED'},409)
      const rate=(name:string,fallback:number)=>{const v=Number(Deno.env.get(name)??fallback);return Number.isFinite(v)&&v>=0?v:fallback}
      const {data:run,error}=await context.admin.rpc('enqueue_first_v9_report',{p_establishment_id:e.id,p_organization_id:e.organization_id,p_user_id:context.user.id,p_language:profile.preferred_language,p_source_generation_id:FIRST_V9_SOURCE,p_rates:{jev_input:rate('JEV_INPUT_USD_PER_MILLION',.042),sol_input:rate('SOL_INPUT_USD_PER_MILLION',2),sol_output:rate('SOL_OUTPUT_USD_PER_MILLION',10)}})
      if(error||!run){const code=['REPORT_OTHER_VERSION_RUNNING','REPORT_V9_SOURCE_REQUIRED','FORBIDDEN'].find(code=>error?.message.includes(code));return json({error:code??'REPORT_ENQUEUE_FAILED'},code==='FORBIDDEN'?403:code?409:500)}
      return json({pending:run.status!=='completed',run:historicalRunStatus(run)},run.status==='completed'?200:202)
    }
    if(body.first_v7===true&&body.first_v8===true)return json({error:'REPORT_VERSION_INVALID'},400)
    if(body.first_v8===true) {
      if(e.id!==FIRST_V8_ESTABLISHMENT)return json({error:'REPORT_V8_SOURCE_REQUIRED'},409)
      const {data:run,error}=await context.admin.rpc('enqueue_first_v8_report',{p_establishment_id:e.id,p_organization_id:e.organization_id,p_user_id:context.user.id,p_language:profile.preferred_language,p_source_generation_id:FIRST_V8_SOURCE})
      if(error||!run){const code=['ENGLISH_COVERAGE_REQUIRED','REPORT_OTHER_VERSION_RUNNING','REPORT_V8_SOURCE_REQUIRED','FORBIDDEN'].find(code=>error?.message.includes(code));return json({error:code??'REPORT_ENQUEUE_FAILED'},code==='FORBIDDEN'?403:code?409:500)}
      return json({pending:run.status!=='completed',run:historicalRunStatus(run)},run.status==='completed'?200:202)
    }
    if(body.first_v7===true) {
      const {data:run,error}=await context.admin.rpc('enqueue_first_v7_report',{p_establishment_id:e.id,p_organization_id:e.organization_id,p_user_id:context.user.id,p_language:profile.preferred_language})
      if(error || !run){const code=['ENGLISH_COVERAGE_REQUIRED','REPORT_OTHER_VERSION_RUNNING','FORBIDDEN'].find(code=>error?.message.includes(code));return json({error:code??'REPORT_ENQUEUE_FAILED'},code==='FORBIDDEN'?403:code?409:500)}
      return json({pending:run.status!=='completed',run:historicalRunStatus(run)},run.status==='completed'?200:202)
    }
    if(typeof body.request_id!=='string'||!/^[a-f0-9-]{36}$/.test(body.request_id))return json({error:'REPORT_CLIENT_UPDATE_REQUIRED'},409)
    const {data:run,error}=await context.admin.rpc('enqueue_current_report',{
      p_establishment:e.id,p_organization:e.organization_id,p_user:context.user.id,p_language:profile.preferred_language,p_request:body.request_id,p_legacy_model:newHistoricalModel(),p_legacy_version:CONSULTANT_VERSION,
    })
    if(error&&/NO_RECENT_TEXT_REVIEWS|NO_(TEXT_)?REVIEWS_AVAILABLE/.test(error.message))return json({error:'NO_REVIEWS_AVAILABLE'});
    if(error?.message.includes('REPORT_ALREADY_IN_PROGRESS'))return json({error:'REPORT_ALREADY_IN_PROGRESS'});
    if(error || !run){const code=['RETENTION_TRANSITION_ACTIVE','REPORT_REQUEST_RETIRED','REPORT_PREVIOUS_OUTCOME_UNCERTAIN','REPORT_BILLING_UNCERTAIN_NO_RETRY','REPORT_OTHER_PIPELINE_RUNNING','FORBIDDEN'].find(code=>error?.message.includes(code));return json({error:code??'REPORT_ENQUEUE_FAILED'},code==='FORBIDDEN'?403:code?409:500)}
    return json({pending:['queued','running','retry'].includes(run.status),run:await currentHistoricalStatus(context.admin,run)},202)
  } catch(error) {
    const code=error instanceof Error && /^[A-Z0-9_]+$/.test(error.message)?error.message:'REPORT_ENQUEUE_FAILED'
    console.warn('HISTORICAL_ENQUEUE_FAILED',{code})
    return json({error:code},code==='UNAUTHORIZED'?401:code==='FORBIDDEN'?403:code==='RATE_LIMITED'?429:500)
  }
})
