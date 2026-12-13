// Only aliased by vite.resume.config.ts. Never part of a production build.
import type { HistoricalRun } from '../../../src/lib/historical-generation'
type Listener = (event: string, session: { user: ReturnType<typeof user> } | null) => void
const listeners=new Set<Listener>()
const user=()=>({id:localStorage.getItem('resume-user') || 'account-a',email:'test@example.test',user_metadata:{}})
const reviewFixture=()=>localStorage.getItem('review-details-test')
const reviewLanguage=()=>localStorage.getItem('review-details-language') || 'vi'
const notificationFixture=()=>JSON.parse(localStorage.getItem('notification-review-fixture') || 'null')
const review=()=>({id:'xom-review',organization_id:'org-account-a',establishment_id:'place-account-a',external_review_id:'google-fixture',
  author_name:'Client',rating:2,text:'Avis de test',original_text:'Avis de test',original_language:'fr',status:'to_process',
  published_at:'2026-10-01T00:00:00Z',created_at:'2026-10-01T00:00:00Z',historical_import:true,ai_status:'completed',
  ai_summary:'OLD SUMMARY MUST NOT APPEAR',review_translations:[],
  review_detailed_rating:reviewFixture()==='empty'?{}:reviewFixture()==='partial'?{service:3}:{'Đồ ăn':4,'Dịch vụ':1,'Bầu không khí':2},
  review_context:reviewFixture()==='empty'?{}:reviewFixture()==='partial'?{'Độ ồn':'Ồn ào, nhưng bạn vẫn trò chuyện được'}:{
    'Độ ồn':'Ồn ào, nhưng bạn vẫn trò chuyện được','Giá mỗi người':'700-800\u00a0N\u00a0₫','Loại hình bữa ăn':'Bữa tối','Quy mô nhóm':'Phù hợp với mọi quy mô nhóm'},
  review_reply_drafts:[{language:reviewLanguage(),draft_text:'Réponse déjà enregistrée',ai_suggested_reply:'Réponse déjà enregistrée',ai_status:'completed',draft_version:1}],
})
const reviewRows=(account:string)=>{
  if(account!=='account-a')return []
  const fixture=notificationFixture()
  if(fixture)return [
    {...review(),...fixture.review},
    ...(fixture.otherReviews??[]).map((row:Partial<ReturnType<typeof review>>)=>({...review(),...row})),
  ] as ReturnType<typeof review>[]
  return reviewFixture()?[review()]:[]
}
export const resumeHarness={queries:[] as string[],invocations:[] as string[],delay:0,fail:false,detailDelay:0,
  reviewReads:[] as {name:string; filters:Record<string,unknown>; select?:string}[],
  stepCalls:[] as Record<string,unknown>[], stepDelay:500, loseResponse:false,
  get run():HistoricalRun|null{return JSON.parse(localStorage.getItem('resume-run') ?? 'null')},
  set run(run:HistoricalRun|null){localStorage.setItem('resume-run',JSON.stringify(run))},
  emit(event:string,id?:string){if(id)localStorage.setItem('resume-user',id);listeners.forEach(fn=>fn(event,event==='SIGNED_OUT'?null:{user:user()}))},
}
const place=(id:string)=>({id:`place-${id}`,organization_id:`org-${id}`,name:id==='account-a'?'Artisan Cafe & Eatery':'Other account restaurant',
  address:'',google_maps_url:'https://maps.google.test',photo_url:null,rating:4.8,total_reviews:1615,active:true,last_sync_at:new Date().toISOString(),next_sync_at:null,sync_status:'ok'})
const report=(id:string)=>({id:`report-${id}`,organization_id:`org-${id}`,establishment_id:`place-${id}`,preferred_language:'vi',
  period_start:'2026-09-01T00:00:00Z',period_end:'2026-10-01T00:00:00Z',google_rating:4.8,google_total_reviews:1615,
  stored_reviews_count:500,negative_reviews_count:40,negative_rate:8,ready_replies_count:0,
  rating_1_count:11,rating_2_count:13,rating_3_count:16,rating_4_count:18,rating_5_count:442,
  data_complete:false,ai_historical_summary:'Cached historical summary',ai_status:'completed',ai_error:null,generated_at:'2026-10-01T01:00:00Z',
  analysis_version:2,sample_reviews_count:500,sample_average_rating:4.734,positive_rate:92,attention_reviews_count:40,
  processed_reviews_count:0,remaining_replies_count:40,food_average:4.73,food_review_count:453,service_average:4.85,service_review_count:452,
  atmosphere_average:4.9,atmosphere_review_count:451,positive_themes:[],negative_themes:[],representative_positive_review_ids:[],representative_attention_review_ids:[],
  ai_overall_summary:'Cached historical summary',source_undated_count:0,
})
class Query implements PromiseLike<{data: unknown;error:null}> {
  private filters:Record<string, unknown>={}
  private fields=''
  private one=false
  constructor(private table:string,private account:string){}
  select(fields=''){this.fields=fields;return this}
  eq(column:string,value:unknown){this.filters[column]=value;return this}
  in(column:string,values:unknown[]){this.filters[column]=values;return this}
  is(){return this} order(){return this} limit(){return this} range(){return this}
  maybeSingle(){this.one=true;return this} single(){return this} update(){return this}
  async result(){
    resumeHarness.queries.push(this.table)
    if(this.table==='reviews'){
      resumeHarness.reviewReads.push({name:'reviews',filters:this.filters,select:this.fields})
      if(this.one&&resumeHarness.detailDelay)await new Promise(resolve=>setTimeout(resolve,resumeHarness.detailDelay))
    }
    if(resumeHarness.delay)await new Promise(resolve=>setTimeout(resolve,resumeHarness.delay))
    if(resumeHarness.fail || localStorage.getItem('resume-offline')==='true' || !navigator.onLine)throw new Error('offline')
    const fixture=notificationFixture()
    const data=this.table==='establishments'?[{...place(this.account),...(fixture&&this.account==='account-a'?{name:fixture.name}:{})}]
      :this.table==='organizations'?[{id:`org-${this.account}`,monitoring_interval_hours:12}]
      :this.table==='profiles'?{preferred_language:reviewLanguage()}
      :this.table==='notification_preferences'?{notification_onboarding_seen:true,notification_permission_status:'denied'}
      :this.table==='reviews'?this.selectedReviews()
      :this.table==='notifications' && fixture && this.account==='account-a'?fixture.notifications.map((item:Record<string,unknown>)=>({organization_id:`org-${this.account}`,user_id:this.account,...item}))
      :this.table==='historical_establishment_reports'?localStorage.getItem('resume-current-only')==='true'?null:report(this.account):[]
    return {data,error:null}
  }
  selectedReviews(){
    const ids=this.filters.id
    const rows=reviewRows(this.account).filter(row=>!ids||(Array.isArray(ids)?ids.includes(row.id):row.id===ids))
      .map(({review_reply_drafts,...row})=>this.fields.includes('review_reply_drafts(')
        ? {...row,review_reply_drafts:review_reply_drafts.filter(draft=>draft.language===this.filters['review_reply_drafts.language'])}
        : row)
    return this.one?rows[0]??null:rows
  }
  then<TResult1={data:unknown;error:null},TResult2=never>(
    fulfilled?:((value:{data:unknown;error:null})=>TResult1|PromiseLike<TResult1>)|null,
    rejected?:((reason:unknown)=>TResult2|PromiseLike<TResult2>)|null,
  ){return this.result().then(fulfilled,rejected)}
}
export const isSupabaseConfigured=true
export const supabase={
  from:(table:string)=>new Query(table,user().id),
  rpc:async(name:string,args:Record<string,unknown>={})=>{
    if(name.startsWith('home_review_')){
      const rows=reviewRows(user().id)
      resumeHarness.reviewReads.push({name,filters:args})
      if(resumeHarness.fail||localStorage.getItem('resume-offline')==='true'||!navigator.onLine)return{data:null,error:new Error('offline')}
      if(name==='home_review_overview'){
        const negative=rows.filter(r=>r.rating<=3), pending=negative.filter(r=>r.status==='to_process')
        return{data:rows.length?[{establishment_id:rows[0].establishment_id,review_count:rows.length,
          average_rating:rows.reduce((total,row)=>total+row.rating,0)/rows.length,negative_count:negative.length,
          negative_pending:pending.length,attention_total:negative.length,attention_pending:pending.length,
          attention_processed:negative.length-pending.length}]:[],error:null}
      }
      if(name==='home_review_corpus'){
        const selected=rows.filter(r=>r.establishment_id===args.p_establishment)
        const dates=selected.map(r=>r.published_at).filter(Boolean).sort()
        return{data:{text_count:selected.filter(r=>r.original_text.trim()).length,first_at:dates[0]??null,last_at:dates.at(-1)??null,
          rating_rows:selected.map(r=>({id:r.id,rating:r.rating,review_detailed_rating:r.review_detailed_rating}))},error:null}
      }
      if(name==='home_review_feed'){
        const date=(row:ReturnType<typeof review>)=>row.published_at??row.created_at
        const page=rows.filter(row=>row.rating<=3&&(args.p_status==='all'||row.status===args.p_status)
          &&(!args.p_establishment||row.establishment_id===args.p_establishment)&&(!args.p_rating||row.rating===args.p_rating)
          &&(!args.p_before_at||date(row)<String(args.p_before_at)||(date(row)===args.p_before_at&&row.id<String(args.p_before_id))))
          .sort((a,b)=>date(b).localeCompare(date(a))||b.id.localeCompare(a.id))
          .slice(0,args.p_kind==='negative'?5:26)
        return{data:page.map(({review_reply_drafts,...row})=>({...row,localized_ai_status:review_reply_drafts.find(d=>d.language===args.p_language)?.ai_status})),error:null}
      }
    }
    if(name!=='read_review_display'||args.p_prepare!==false)return{data:null,error:new Error('UNSUPPORTED_TEST_RPC')}
    const fixture=notificationFixture(),row=fixture?.review,language=reviewLanguage()
    if(!row||user().id!=='account-a'||!(args.p_reviews as string[]|undefined)?.includes(row.id))return{data:[],error:null}
    const translated=row.review_translations?.find((t:{language:string})=>t.language===language)?.translated_text
    return{data:[{review_id:row.id,language,original_text:row.original_text,status:translated?'translated':'missing',translated_text:translated??null}],error:null}
  },
  auth:{
    getSession:async()=>({data:{session:{user:user()}}}),
    getUser:async()=>({data:{user:user()}}),
    onAuthStateChange:(listener:Listener)=>{listeners.add(listener);return{data:{subscription:{unsubscribe:()=>listeners.delete(listener)}}}},
    signOut:async()=>{resumeHarness.emit('SIGNED_OUT');return {error:null}},
  },
  channel:()=>({on(){return this},subscribe(){return this}}),removeChannel:async()=>undefined,
  functions:{invoke:async(name:string, options?:{body:Record<string,unknown>})=>{
    resumeHarness.invocations.push(name)
    if(name==='test-restaurant-recommendations'&&localStorage.getItem('recommendation-test-fixture')==='true'){
      if(localStorage.getItem('recommendation-case')==='forbidden')return{data:null,error:{context:new Response('{}',{status:403})}};
      const {recommendationResponse}=await import('./recommendation-response');
      return{data:recommendationResponse(options?.body??{}),error:null};
    }
    if(name==='get-historical-report-status'){
      if(!navigator.onLine || localStorage.getItem('resume-offline')==='true')return{data:null,error:new Error('offline')}
      if(localStorage.getItem('server-owned-report-test')==='true')return {data:await (await fetch('/__test/historical-status')).json(),error:null}
      return{data:{run:resumeHarness.run},error:null}
    }
    if(name==='parallel-reports' && options?.body.action==='read_current'){
      if(!navigator.onLine || localStorage.getItem('resume-offline')==='true')return{data:null,error:new Error('offline')}
      if(localStorage.getItem('resume-current-only')==='true'){
        const {parallelPresentationRow}=await import('../../fixtures/parallel-presentation')
        const language=reviewLanguage()==='fr'?'fr':'vi'
        return{data:{routing:{engine:'jev_sol_v2'},legacy_report:null,versions:[],experimental:parallelPresentationRow(language),run:null,tasks:[]},error:null}
      }
      return {data:{routing:{engine:'sol_legacy'},legacy_report:report(user().id),versions:[],experimental:null,run:null,tasks:[]},error:null}
    }
    if(name==='generate-historical-report' && resumeHarness.run?.status==='failed' && typeof options?.body.request_id==='string'){
      resumeHarness.stepCalls.push(options.body)
      const run={...resumeHarness.run,request_id:options.body.request_id,generation_id:'fresh-attempt',status:'queued' as const,progress:0,resumable:false,error_code:null}
      resumeHarness.run=run
      return {data:{run},error:null}
    }
    if(name==='generate-historical-report' && resumeHarness.run?.status==='running'){
      resumeHarness.stepCalls.push(options?.body ?? {})
      const run=resumeHarness.run
      resumeHarness.run={...run,resumable:false}
      await new Promise(resolve=>setTimeout(resolve,resumeHarness.stepDelay))
      const progress=run.progress+1
      resumeHarness.run={...run,progress,status:progress>=5?'completed':'running',resumable:!resumeHarness.loseResponse}
      if(resumeHarness.loseResponse)return{data:null,error:new Error('CLIENT_REQUEST_INTERRUPTED')}
      return{data:progress>=5?{report:report(user().id)}:{pending:true,generation_id:run.generation_id,progress,total_steps:5},error:null}
    }
    return{data:null,error:new Error('NO_AI_ALLOWED_IN_RESUME_TEST')}
  }},
}
