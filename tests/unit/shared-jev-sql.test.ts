// @vitest-environment node
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {readFileSync} from 'node:fs';
import {beforeAll,afterAll,beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {sharedJevIdentities,sharedMissingIds,sharedBatchPlans,automaticJevSnapshot,SHARED_JEV_VERSION} from '../../supabase/functions/_shared/shared-jev-analysis';
import {directHash} from '../../supabase/functions/_shared/jev-direct-categories';
import {analysisTextSha256} from '../../supabase/functions/_shared/analysis-text';
import {currentReportProtocol} from '../../supabase/functions/_shared/current-report-v2';
import {currentBatchManifest} from '../../supabase/functions/_shared/current-batch-report';
import {prepareHistoricalSnapshot,type HistoricalJob} from '../../supabase/functions/_shared/historical-report-worker';
import {MIXED_SELECTOR_VERSION,evidenceSelectorBinding} from '../../supabase/functions/_shared/report-evidence-selector';
import {BatchMemory,mockBatchJevResponse,mockBatchSolResponse} from '../../supabase/functions/_shared/current-batch-probe';
import {processBatchExperiment,validateBatchTask,type BatchExperimentPort,type BatchRun,type BatchTask} from '../../supabase/functions/_shared/jev-batch-experiment';
import {saveBatchReceipt} from '../../supabase/functions/_shared/jev-batch-receipt';
const org='10000000-0000-4000-8000-000000000001',est='20000000-0000-4000-8000-000000000001',actor='30000000-0000-4000-8000-000000000001';
const schema=JSON.parse(readFileSync('tests/fixtures/shared-jev-schema-before.json','utf8'));
const definitions=JSON.parse(readFileSync('tests/fixtures/shared-jev-functions-before.json','utf8'));
let db:PGlite,deny:ReturnType<typeof vi.spyOn>;
const q=async<T=Record<string,unknown>>(sql:string,args:unknown[]=[])=> (await db.query<T>(sql,args)).rows;
const rpc=async<T=Record<string,unknown>>(fn:string,args:unknown[])=> (await q<{v:T}>('select to_jsonb(public.'+fn+'('+args.map((_,i)=>'$'+(i+1)).join(',')+')) v',args))[0].v;
beforeAll(async()=>{
 deny=vi.spyOn(globalThis,'fetch').mockRejectedValue(Error('NETWORK_FORBIDDEN'));
 db=new PGlite({extensions:{pgcrypto}});await db.waitReady;
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema private;create schema extensions;create extension pgcrypto with schema extensions;create schema auth;create function auth.uid() returns uuid language sql as $$select null::uuid$$;");
 for(const table of [...new Set(schema.columns.map((c:{schema:string;table:string})=>c.schema+'.'+c.table))]){
  const cols=schema.columns.filter((c:{schema:string;table:string})=>c.schema+'.'+c.table===table);
  await db.exec('create table '+table+'('+cols.map((c:{column:string;type:string;default:string|null})=>'"'+c.column+'" '+c.type+(c.default?' default '+c.default:'')).join(',')+')');
 }
 for(const [file,name] of [['20261010080134_jev_economy_preparation.sql','jev_economy_canonical'],['20261014160258_jls_restaurant_delegated_preparation.sql','jls_restaurant_hash']]){
  const s=readFileSync('supabase/migrations/'+file,'utf8'),start=s.indexOf('create function public.'+name);await db.exec(s.slice(start,s.indexOf('$$;',start)+3));
 }
 const policy=readFileSync('supabase/migrations/20261025094916_latest_150_review_policy.sql','utf8'),retStart=policy.indexOf('create or replace function public.retained_review_ids(');
 await db.exec("create function public.review_usable_text(a text,b text) returns text language sql as $$select nullif(btrim(coalesce(nullif(a,''),b)), '')$$;");
 await db.exec(policy.slice(retStart,policy.indexOf('$$;',retStart)+3));
 const native=readFileSync('supabase/migrations/20261025161612_account_native_google_language.sql','utf8'),fpStart=native.indexOf('create or replace function public.review_corpus_fingerprint(');
 await db.exec(native.slice(fpStart,native.indexOf('$$;',fpStart)+3));
 for(const c of schema.constraints)await db.exec('alter table '+c.schema+'.'+c.table+' add constraint "'+c.name+'" '+c.definition.replaceAll('digest(', 'extensions.digest('));
 const needed=['private.retention_retire_source','private.store_current_report_publication','public.freeze_recent_review_source','public.prepare_current_v2_protocol',
  'public.commit_incremental_review_sync','public.guard_batch_frozen_data','public.jev_batch_create_current','public.jev_batch_claim_sol','public.jev_batch_save_projection',
  'public.jev_batch_recover','public.retention_batch_allowed','public.jev_batch_claim','public.jev_batch_receive','public.jev_batch_refresh_usage','public.jev_batch_continue_received'];
 for(const name of needed)await db.exec(definitions[name]);
 for(const [file,name] of [['20261027152036_restaurant_recommendation_sheets_v1.sql','recommendation_key_v1'],['20261025021329_recent_text_retention_policy.sql','retention_number']]){
  const sql=readFileSync('supabase/migrations/'+file,'utf8'),start=sql.indexOf('create function private.'+name+'(');await db.exec(sql.slice(start,sql.indexOf('$$;',start)+3));
 }
 for(const d of Object.values(JSON.parse(readFileSync('tests/fixtures/shared-jev-helpers-before.json','utf8'))))await db.exec(d as string);
 for(const [file,names] of [['20261026132413_pin_report_evidence_selector.sql',['report_evidence_selector_sha','report_evidence_selector_matches']],['20261026161509_pin_mixed_source_evidence_selector.sql',['report_evidence_selector_sha','report_request_evidence_selector_matches']]] as const){
  const sql=readFileSync('supabase/migrations/'+file,'utf8');for(const name of names){const start=sql.indexOf('create'+(sql.includes('create or replace function public.'+name+'(')?' or replace':'')+' function public.'+name+'(');expect(start).toBeGreaterThan(-1);await db.exec(sql.slice(start,sql.indexOf('$$;',start)+3));}
 }
 await db.exec("create or replace function private.enqueue_review_ai() returns trigger language plpgsql as $$begin if new.historical_import then return new;end if;return new;end$$;create table public.test_dispatch(id uuid);create or replace function public.jev_batch_wake(p_run uuid) returns bigint language plpgsql as $$begin insert into public.test_dispatch values(p_run);return 1;end$$;");
 for(const guard of JSON.parse(readFileSync('tests/fixtures/shared-jev-report-guards-before.json','utf8'))){await db.exec(guard.definition);await db.exec(guard.trigger);}
 await db.exec(readFileSync('supabase/migrations/20261029042839_shared_jev_analysis.sql','utf8'));
 await db.exec(readFileSync('supabase/migrations/20261214035312_shared_jev_pending_owner_index.sql','utf8'));
 await db.exec(readFileSync('supabase/migrations/20261214083525_jev_bind_batch_mapping_once.sql','utf8'));
 await db.exec('create table public.profiles(user_id uuid,preferred_language text);');
 // Empty legacy pipelines and inert retention/dispatch: no provider transport.
 await db.exec("create table public.analysis_jls_sol_ready_operations(run_id uuid,request_count int,status text,receipt jsonb);create table public.analysis_jls_restaurant_runs(id uuid,status text);create table public.review_reply_drafts(review_id uuid,language text,ai_status text,draft_text text,ai_suggested_reply text);create function private.apply_recent_review_retention(uuid,timestamptz) returns void language sql as $$select$$;");
 const autoDefinitions=JSON.parse(readFileSync('tests/fixtures/automatic-report-functions-before.json','utf8'));
 await db.exec(autoDefinitions['public.enqueue_current_report']);
 await db.exec(readFileSync('supabase/migrations/20261029081147_automatic_report_refresh.sql','utf8'));
 await db.exec(readFileSync('supabase/migrations/20261029084010_retire_obsolete_report_refresh_checks.sql','utf8'));
 await db.exec('create table public.review_corpus_states(establishment_id uuid primary key,fingerprint text);');
 await db.exec(readFileSync('tests/fixtures/current-report-sql-before-review-window.sql','utf8'));
 await db.exec(readFileSync('supabase/migrations/20261201134753_freeze_latest_report_reviews_without_retention.sql','utf8'));
 await db.exec('create trigger batch_frozen before update on public.analysis_jev_batch_runs for each row execute function public.guard_batch_frozen_data();create trigger task_frozen before update on public.analysis_jev_batch_tasks for each row execute function public.guard_batch_frozen_data();');
 const guards=JSON.parse(readFileSync('tests/fixtures/report-selector-functions-before.json','utf8'));
 await db.exec(guards.definitions.find((f:{name:string})=>f.name==='guard_report_request').definition);
 await db.exec('create trigger report_request_immutable before update or delete on public.report_generation_requests for each row execute function public.guard_report_request()');
 await db.exec('grant usage on schema private,extensions to service_role;grant all on all tables in schema public,private to service_role;');
 await db.exec("alter table public.report_generation_requests alter column evidence_selector_version set default 'sol-evidence-started-source-mixed-completion-v1',alter column evidence_selector_sha256 set default 'ed41510685e7897f0f0252fee2a9323140dc49e630d7524a51e706b35d09f1b5';");
 await q('insert into public.organizations(id) values($1)',[org]);
 await q("insert into public.establishments(id,organization_id,name,active) values($1,$2,'Synthetic fixture',true)",[est,org]);
 await q("insert into public.organization_members(organization_id,user_id,role) values($1,$2,'owner')",[org,actor]);
 await q("insert into public.profiles values($1,'vi')",[actor]);
 await db.exec("insert into public.review_corpus_policy(id,enabled,paused,ingestions_paused) values(true,true,false,false);update private.shared_jev_runtime set enabled=true;");
},60000);
beforeEach(()=>db.exec('begin;set local role service_role'));
afterEach(async()=>{await db.exec('rollback');expect(deny).not.toHaveBeenCalled();});
afterAll(async()=>{await db.close();deny.mockRestore();});

async function autoReference(n=100){
 const s=await source(n);
 for(const [i,r] of s.rows.entries())await q("insert into public.reviews(id,organization_id,establishment_id,external_review_id,rating,original_text,original_language,published_at) values($1,$2,$3,$4,5,$5,'vi','2026-01-01'::timestamptz+$6*interval '1 second')",[r.id,org,est,r.external_review_id,r.original_text,i]);
 await q("update public.historical_report_runs set status='completed',created_at=clock_timestamp()-interval '1 day' where id=$1",[s.id]);
 const report=crypto.randomUUID();
 await q("insert into public.current_report_publications(establishment_id,organization_id,language,report_id,source_run_id,source_created_at,generated_at,scope,document,source_bindings,evidence_bindings,stale,provenance) select $1,$2,'vi',$3,$4,clock_timestamp()-interval '1 day',clock_timestamp()-interval '1 day',jsonb_build_object('policy_epoch',epoch,'review_count',$5::int),'{\"state\":\"completed\",\"controls\":{\"technical_checks_passed\":true}}',$6,'[]',false,'{}' from public.review_corpus_policy",[est,org,report,s.id,n,s.rows.map(r=>({id:r.id}))]);
 await db.exec("insert into public.report_pipeline_settings(id,engine,jev_transport) values(true,'jev_sol_v2','batch_initial_v1') on conflict(id) do update set engine='jev_sol_v2',jev_transport='batch_initial_v1';update private.automatic_report_runtime set enabled=true;");
 return {...s,report};
}
async function fresh(n:number,negative=0){
 const ids=[];for(let i=0;i<n;i++){const id=crypto.randomUUID();ids.push(id);await q("insert into public.reviews(id,organization_id,establishment_id,external_review_id,rating,requires_attention,historical_import,original_text,published_at) values($1,$2,$3,$4,$5::smallint,$5::smallint<=3,true,null,clock_timestamp()-interval '1 hour'+$6*interval '1 second')",[id,org,est,'new-google-'+i,i<negative?3:5,i]);}return ids;
}

async function seedReportWindow(count:number) {
 // Exercise an overfull source directly. Live admission and Cron are absent
 // here so selection must succeed while all older rows are still present.
 await q(`insert into public.reviews(organization_id,establishment_id,external_review_id,rating,original_text,
   original_language,published_at,created_at,review_detailed_rating,requires_attention,historical_import)
   select $1,$2,'window-'||g,case when $3::int=220 and g<=70 then 1 else 4 end,
    case when $3=220 and g=$3 then '   ' when $3=220 and g<=70 then 'EXCLUDED_OLD_REVIEW'
      else 'Món ăn ngon, nhân viên thân thiện, không gian đẹp. Avis '||g end,
    'vi',case when $3=80 and g<=40 then '2020-01-01'::timestamptz+g*interval '1 day'
      else now()-interval '2 months'+g*interval '1 hour' end,
    now()-g*interval '1 minute',
    jsonb_build_object('Dịch vụ',case when $3=220 and g<=70 then 1 else 5 end),($3=220 and g<=70),true
   from generate_series(1,$3::int) g order by (g*101)%221`,[org,est,count]);
 // A call to the former launch-time cleanup fails the test. The read-time
 // freshness check must also function without a row written by the sweep.
 await db.exec(`reset role;
   create or replace function private.apply_recent_review_retention(uuid,timestamptz) returns void
     language plpgsql as $$begin raise exception 'RETENTION_MUST_NOT_RUN_AT_REPORT_LAUNCH';end$$;
   create trigger recent_text_bind_scope after insert on public.report_generation_requests
     for each row execute function private.retention_bind_scope();
   alter trigger pin_shared_jev_after on public.report_generation_requests rename to recent_text_pin_shared_jev_after_scope;
   set local role service_role;`);
}

const batchSqlPort:BatchExperimentPort={
 load:async id=>({run:(await q<BatchRun>('select * from public.analysis_jev_batch_runs where id=$1',[id]))[0],
  tasks:await q<BatchTask>('select * from public.analysis_jev_batch_tasks where run_id=$1 order by number',[id])}),
 sharedRead:id=>rpc('jev_shared_read',[id]),
 sharedRefresh:id=>rpc('jev_shared_refresh',[id]),
 claim:(id,worker)=>rpc('jev_batch_claim',[id,worker]),
 receive:(id,worker,receipt,sha)=>saveBatchReceipt((name,args)=>rpc(name,Object.values(args)),id,worker,receipt,sha),
 project:(id,worker,body,sha,error)=>rpc('jev_batch_save_projection',[id,worker,body,sha,error??null]),
 draft:(id,body,sha)=>rpc('jev_batch_save_draft',[id,body,sha]),
 envelope:(id,body,sha)=>rpc('jev_batch_save_envelope',[id,body,sha]),
 claimSol:(id,worker)=>rpc('jev_batch_claim_sol',[id,worker]),
 receiveSol:(id,worker,body,sha)=>rpc('jev_batch_receive_sol',[id,worker,body,sha]),
 finish:(id,state,result,usage,error)=>rpc('jev_batch_finish',[id,state,result,usage,error??null]),
};

async function checkFrozenReport(run:HistoricalJob,count:number,first:number,last:number,throughDatabase=false) {
 const expectedIds=Array.from({length:count},(_,index)=>'window-'+(first+index)).sort();
 const expectedRows=run.snapshot.retention_frozen_rows!;
 const textless=last===220?1:0;
 expect(expectedRows.map(r=>r.external_review_id).sort()).toEqual(expectedIds);
 expect(run.snapshot.retention).toMatchObject({selection:'latest_published_reviews_v1',review_count:count,cutoff:null});
 const currentHash=await rpc<string>('review_corpus_fingerprint',[est]);
 expect(run.snapshot.retention!.fingerprint).toBe(currentHash);
 expect(run.snapshot.retention_establishment).toMatchObject({total_reviews:count,rating:4});
 const previousScope=structuredClone(run.snapshot.retention);
 if(last===220) {
  // A new arrival and a text/score edit after launch cannot enter this report.
  await fresh(1,1);
  await q("update public.reviews set rating=1,requires_attention=true,original_text='MODIFIED_AFTER_FREEZE' where external_review_id='window-220'");
 }
 const {prepared,protocol,shared_jev_version}=await sealReport(run);
 expect(prepared.snapshot.retention).toEqual(previousScope);
 expect(prepared.snapshot.base).toMatchObject({stored_reviews_count:count,customer_rating_statistics:{
  total_reviews:count,overall:{count,average:4},categories:{service:{count,average:5}},
 }});
 expect(prepared.snapshot.reviews.map(r=>r.external_review_id).sort()).toEqual(expectedIds);
 expect(prepared.snapshot.reviews.filter(r=>!r.analysis_text)).toHaveLength(textless);
 expect(protocol.body.source_snapshot.reviews.map(r=>r.google_review_id).sort()).toEqual(expectedIds);
 const manifest=await currentBatchManifest(protocol,s=>Math.ceil(s.length/4));
 expect(manifest.body.template.statistics).toMatchObject({
   scope:{source_reviews:count,analysed_text_reviews:count-textless,textless_statistics_only:textless},star_distribution_all:{1:0,4:count},
 });
 const textIds=expectedRows.filter(r=>r.original_text!==null).map(r=>r.id).sort();
 expect(manifest.body.plans.flatMap(p=>p.review_ids).sort()).toEqual(textIds);
 const batch=await queueSealedReport(run.id,protocol,shared_jev_version);
 const [{report_id}]=await q<{report_id:string}>('select report_id from public.analysis_jev_batch_runs where id=$1',[batch]);
 if(last===220) {
  expect((await q<{ok:boolean}>('select private.retention_retire_source($1,$2) ok',[run.id,'CORPUS_CHANGED']))[0].ok).toBe(false);
  expect(await rpc<boolean>('retention_batch_allowed',[batch])).toBe(true);
 }

 const memory=new BatchMemory(manifest),port=throughDatabase?batchSqlPort:memory.port;
 const batchId=throughDatabase?batch:memory.run.id,solInputs:string[]=[];
 const http:typeof fetch=async(url,options)=>{
  const body=String(options?.body);
  expect(body).not.toMatch(/EXCLUDED_OLD_REVIEW|MODIFIED_AFTER_FREEZE/);
  if(String(url)==='https://api.typesafe.ai/v1/systemone')return new Response(JSON.stringify(mockBatchJevResponse(JSON.parse(body))));
  if(String(url)!=='https://api.openai.com/v1/responses')throw Error('UNEXPECTED_MOCK_ENDPOINT');
  solInputs.push(body);
  const {run:batchRun}=await port.load(batchId);
  return new Response(JSON.stringify({model:'gpt-6.1-sol',status:'completed',usage:{input_tokens:10,output_tokens:20},
   output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(mockBatchSolResponse(batchRun.envelope!))}]}]}));
 };
 for(let i=0;i<32&&(await port.load(batchId)).run.armed;i++)await processBatchExperiment(port,batchId,{jev:'MOCK',sol:'MOCK'},http);
 expect(solInputs).toHaveLength(1);

 if(!throughDatabase) {
  expect(memory.published?.state).toBe('completed');
  await q(`update public.analysis_parallel_reports set state='completed',generated_at=clock_timestamp(),
    controls=$2,derived_report=$3,statistics=$4 where id=$1`,
   [report_id,memory.published!.controls,memory.published!.derived_report,memory.published!.statistics]);
 }
 const [stored]=await q<{state:string;controls:{evidence:{review_id:string;quote:string}[]}}>(
  'select state,controls from public.analysis_parallel_reports where id=$1',[report_id]);
 expect(stored.state).toBe('completed');
 const {controls}=stored;
 expect(controls.evidence.length).toBeGreaterThan(0);
 for(const item of controls.evidence) {
  expect(textIds).toContain(item.review_id);
  expect(expectedRows.find(r=>r.id===item.review_id)?.original_text).toContain(item.quote);
 }
 const [published]=await q<{source_bindings:{id:string}[];evidence_bindings:{review_id:string}[];stale:boolean}>(
  'select source_bindings,evidence_bindings,stale from public.current_report_publications where source_run_id=$1',[run.id]);
 expect(published.source_bindings.map(r=>r.id).sort()).toEqual(expectedRows.map(r=>r.id).sort());
 expect(published.evidence_bindings.map(r=>r.review_id)).toEqual(controls.evidence.map(r=>r.review_id));
 expect(published.stale).toBe(last===220);
 expect(await q('select * from public.review_corpus_states')).toEqual([]);
 return {report_id,expectedRows,batch};
}

async function sealReport(run:HistoricalJob) {
 const noDb=new Proxy({},{get(){throw Error('FROZEN_REPORT_MUST_NOT_READ_LIVE_REVIEWS');}});
 const prepared=await prepareHistoricalSnapshot(noDb as never,run);
 await q('update public.historical_report_runs set snapshot=$2 where id=$1',[run.id,prepared.snapshot]);
 const [{id:request_id,shared_jev_version,evidence_selector_version,evidence_selector_sha256}]=await q<{
   id:string;shared_jev_version:string|null;evidence_selector_version:string;evidence_selector_sha256:string
 }>('select id,shared_jev_version,evidence_selector_version,evidence_selector_sha256 from public.report_generation_requests where source_run_id=$1',[run.id]);
 const protocol=await currentReportProtocol({...run,snapshot:prepared.snapshot as HistoricalJob['snapshot'],
  engine:'jev_sol_v2',requested_by:actor,request_id,shared_jev_version,evidence_selector_version,evidence_selector_sha256});
 await rpc('prepare_current_v2_protocol',[run.id,protocol.body,protocol.sha256]);
 return {prepared,protocol,shared_jev_version};
}

async function queueSealedReport(id:string,protocol:Awaited<ReturnType<typeof currentReportProtocol>>,sharedVersion:string|null) {
 const allocation=sharedVersion?await rpc<{review_id:string;owned:boolean;state:string;task_id:string|null}[]>(
  'jev_shared_allocate',[id,await sharedJevIdentities(protocol.body.source_snapshot.reviews)]):null;
 const manifest=await currentBatchManifest(protocol,s=>Math.ceil(s.length/4),allocation?{missing_ids:sharedMissingIds(allocation)}:undefined);
 return rpc<string>('jev_batch_create_current',[id,manifest.body,manifest.sha256]);
}

it('a manual non-shared report selects only the latest 150 of 220 shuffled reviews and freezes its input',async()=>{
 await seedReportWindow(220);
 await db.exec('update private.shared_jev_runtime set enabled=false;');
 await db.exec("insert into public.report_pipeline_settings(id,engine,jev_transport) values(true,'jev_sol_v2','batch_initial_v1')");
 const run=await rpc<HistoricalJob>('enqueue_current_report',[est,org,actor,'vi',crypto.randomUUID(),'gpt-6.1-sol',8]);
 await checkFrozenReport(run,150,71,220);
 expect(await q('select count(*)::int n from public.reviews')).toEqual([{n:221}]);
},90000);

it('an automatic report also excludes all 70 older reviews and uses the same frozen source at publication',async()=>{
 await autoReference(2);
 await db.exec('delete from public.reviews;');
 await seedReportWindow(220);
 expect(await triggerAuto()).toBe('enqueued');
 const [run]=await q<HistoricalJob>("select * from public.historical_report_runs where status='queued'");
 await checkFrozenReport(run,150,71,220);
 expect(await q('select count(*)::int n from public.reviews')).toEqual([{n:221}]);
},90000);

it('includes all 80 reviews when half are older than six months',async()=>{
 await seedReportWindow(80);
 await db.exec("insert into public.report_pipeline_settings(id,engine,jev_transport) values(true,'jev_sol_v2','batch_initial_v1')");
 const run=await rpc<HistoricalJob>('enqueue_current_report',[est,org,actor,'vi',crypto.randomUUID(),'gpt-6.1-sol',8]);
 expect(run.snapshot.retention!.period_start.slice(0,10)).toBe('2020-01-02');
 await checkFrozenReport(run,80,1,80);
 const view=await rpc<{scope:{stale:boolean}}>('read_current_report_publication',[est,'vi']);
 expect(view.scope.stale).toBe(false);
 expect(await q('select count(*)::int n from public.reviews')).toEqual([{n:80}]);
},90000);

it('excluded text cannot make an all-textless selection eligible for a narrative',async()=>{
 await seedReportWindow(220);
 await q("update public.reviews set text=null,original_text=null where original_text not like 'EXCLUDED_OLD_REVIEW'");
 await expect(rpc('freeze_recent_review_source',[est,org,'vi',new Date().toISOString()])).rejects.toThrow('NO_TEXT_REVIEWS_AVAILABLE');
});


describe('manual report lifecycle, isolated database and simulated providers',()=>{
 const launch=(intent=crypto.randomUUID(),language='vi')=>rpc<HistoricalJob>('enqueue_current_report',[est,org,actor,language,intent,'gpt-6.1-sol',8]);
 const wakeCount=async()=>Number((await q<{n:string}>("select count(*) n from public.test_report_outbox where body='{}'"))[0].n);
 const asOwner=async(sql:string,args:unknown[]=[])=>{
  await db.exec('reset role');
  try {return await q(sql,args);} finally {await db.exec('set local role service_role');}
 };
 const expectSqlError=async(action:()=>Promise<unknown>,error:string)=>{
  await db.exec('savepoint expected_error');
  try{await expect(action()).rejects.toThrow(error);}
  finally{await db.exec('rollback to savepoint expected_error; release savepoint expected_error');}
 };
 const closeAndRead=async(sourceId:string,code='REPORT_JEV_REFRESH_INTERRUPTED')=>{
  expect(await rpc('fail_manual_report_attempt',[sourceId,code])).toBe(true);
  expect(await q('select status,error_code from public.historical_report_runs where id=$1',[sourceId])).toEqual([{status:'failed',error_code:code}]);
 };
 const createBatch=async(run:HistoricalJob)=>{
  const {protocol,shared_jev_version}=await sealReport(run);
  return queueSealedReport(run.id,protocol,shared_jev_version);
 };
 const saveFirstReceipt=async(batch:string)=>{
  const lot=await rpc<BatchTask>('jev_batch_claim',[batch,'manual-first-worker']);
  expect(lot.status).toBe('reserved');
  const raw=JSON.stringify(mockBatchJevResponse(JSON.parse(lot.request_wire)));
  const receipt={request_sha256:lot.request_sha256,raw_response_text:raw,raw_response_sha256:await analysisTextSha256(raw),
   http_status:200,error:null,served_model:'jev-1.13.0',usage:{input_tokens:101,output_tokens:202},duration_ms:10};
  expect(await rpc('jev_batch_receive',[lot.id,'manual-first-worker',receipt,await directHash(receipt)])).toBe(true);
  return lot;
 };

 beforeEach(async()=>{
  await db.exec('reset role');
  await db.exec(readFileSync('tests/fixtures/manual-report-sql-before-lifecycle.sql','utf8'));
  const sql=readFileSync('supabase/migrations/20261028133850_google_maps_price_provenance.sql','utf8');
  const start=sql.indexOf('create or replace function private.recommendation_spend_context_v1(');
  await db.exec(sql.slice(start,sql.indexOf('$$;',start)+3));
  const readMaintenance=()=>q("select pg_get_functiondef('public.maintain_recent_review_corpora()'::regprocedure) as definition");
  const maintenance=await readMaintenance();
  // The migration matches multiline SQL from pg_get_functiondef verbatim.
  await db.exec(readFileSync('supabase/migrations/20261201152425_manual_report_attempt_lifecycle.sql','utf8').replaceAll('\r\n','\n'));
  await db.exec(readFileSync('supabase/migrations/20261214042334_jev_report_verify_frozen_corpus_first.sql','utf8'));
  expect(await readMaintenance()).toEqual(maintenance);
  await db.exec("insert into public.report_pipeline_settings(id,engine,jev_transport) values(true,'jev_sol_v2','batch_initial_v1');set local role service_role");
 });

 it.each([[220,150,71],[80,80,1]])('uses the sealed %i → %i selection throughout publication',async (total,selected,start)=>{
  await seedReportWindow(total);
  const run=await launch();
  const {batch}=await checkFrozenReport(run,selected,start,total,true);
  expect(await q('select status from public.historical_report_runs where id=$1',[run.id])).toEqual([{status:'completed'}]);
  expect(await q("select body from public.test_report_outbox where body->>'mode'='manual_report_cleanup'")).toEqual([{
   body:{mode:'manual_report_cleanup',source_run_id:run.id}
  }]);
  const [published]=await q('select document,source_bindings,evidence_bindings from public.current_report_publications where source_run_id=$1',[run.id]);
  expect(await rpc('cleanup_manual_report_attempt',[run.id])).toBe('cleaned');
  expect(await rpc('cleanup_manual_report_attempt',[run.id])).toBe('already_cleaned');
  expect(await q('select document,source_bindings,evidence_bindings from public.current_report_publications where source_run_id=$1',[run.id])).toEqual([published]);
  expect(await q('select id from public.analysis_jev_batch_tasks where run_id=$1',[batch])).toHaveLength(0);
  expect(await q('select outcome,input_tokens,output_tokens,attempts from private.provider_attempt_ledger where source_key=$1',[batch])).toMatchObject([{outcome:'completed',input_tokens:10,output_tokens:20,attempts:1}]);
  expect(await q("select snapshot?'reviews' as working_data from public.historical_report_runs where id=$1",[run.id])).toEqual([{working_data:false}]);
  expect(await q('select count(*)::int n from public.reviews')).toEqual([{n:total+(total===220?1:0)}]);
 },90000);

 it('binds three pilot-sized lots once and leaves a reusable analysis out of the native requests',async()=>{
  await seedReportWindow(150);
  await q(`update public.reviews set original_text=null,text=null where id in (
    select id from public.reviews where establishment_id=$1 order by published_at,id limit 18
  )`,[est]);

  const run=await launch();
  const {protocol,shared_jev_version}=await sealReport(run);
  expect(shared_jev_version).toBe(SHARED_JEV_VERSION);
  expect(protocol.body.source_snapshot.reviews).toHaveLength(150);
  const refs=await sharedJevIdentities(protocol.body.source_snapshot.reviews);
  expect(refs).toHaveLength(132);
  type Allocation={review_id:string;owned:boolean;state:string;task_id:string|null}[];
  const allocateReviews=()=>rpc<Allocation>('jev_shared_allocate',[run.id,refs]);
  expect(sharedMissingIds(await allocateReviews())).toHaveLength(132);

  const reused=refs[0].review_id;
  await q(`update private.shared_jev_analyses a
    set state='ready',result='{}',result_sha256=public.jls_restaurant_hash('{}')
    from private.shared_jev_consumers c
    where a.identity_sha256=c.identity_sha256 and c.consumer_id=$1 and c.review_id=$2`,[run.id,reused]);

  const missing=sharedMissingIds(await allocateReviews());
  expect(missing).toHaveLength(131);
  const manifest=await currentBatchManifest(protocol,s=>Math.ceil(s.length/4),{missing_ids:missing});
  expect(manifest.body.plans.map(plan=>plan.reviews)).toEqual([50,50,31]);
  const create=()=>rpc<string>('jev_batch_create_current',[run.id,manifest.body,manifest.sha256]);
  const batch=await create();
  expect(await create()).toBe(batch);

  const assignments=await q<{review_id:string;number:number;request_sha256:string}>(`
    select a.source_review_id review_id,t.number,a.request_sha256
    from private.shared_jev_analyses a join public.analysis_jev_batch_tasks t on t.id=a.task_id
    where t.run_id=$1`,[batch]);
  const expected=manifest.body.plans.flatMap(plan=>plan.review_ids.map(review_id=>({
    review_id,number:plan.number,request_sha256:plan.request_sha256,
  })));
  const byReview=(a:{review_id:string},b:{review_id:string})=>a.review_id.localeCompare(b.review_id);
  expect(assignments.sort(byReview)).toEqual(expected.sort(byReview));

  const saved=await allocateReviews();
  expect(saved.find(row=>row.review_id===reused)).toMatchObject({state:'ready',task_id:null});
  expect(await q('select number,request_count from public.analysis_jev_batch_tasks where run_id=$1 order by number',[batch]))
   .toEqual([{number:1,request_count:0},{number:2,request_count:0},{number:3,request_count:0}]);
 },90000);

 it('enqueues one attempt for a double click and refuses a simultaneous request in another language',async()=>{
  await seedReportWindow(80);
  const id=crypto.randomUUID();
  const [first,second,extra]=await Promise.all([launch(id),launch(id),launch()]);
  expect([second.id,extra.id]).toEqual([first.id,first.id]);
  expect(await wakeCount()).toBe(1);
  await expectSqlError(()=>launch(crypto.randomUUID(),'fr'),'REPORT_ALREADY_IN_PROGRESS');
  expect(await q('select * from public.report_generation_requests')).toHaveLength(1);
  expect(await q('select enabled from private.automatic_report_runtime')).toEqual([{enabled:false}]);
  expect(await triggerAuto()).toBe('disabled');
  expect(await q('select * from public.analysis_jev_batch_tasks')).toHaveLength(0);
 });

 it('keeps distinct organizations from launching over each other on an authorized shared restaurant',async()=>{
  await seedReportWindow(80);
  const shared=crypto.randomUUID(),otherOrg=crypto.randomUUID(),otherEst=crypto.randomUUID();
  await asOwner("update private.shared_restaurant_runtime set enabled=true");
  await asOwner('insert into private.shared_restaurant_pilot_places values($1)',['ChIJverifiedFixture']);
  await q('update public.establishments set place_id=$1 where id=$2',['ChIJverifiedFixture',est]);
  await q('insert into public.organizations(id) values($1)',[otherOrg]);
  await q("insert into public.establishments(id,organization_id,name,place_id,active) values($1,$2,'Another tenant',$3,true)",[otherEst,otherOrg,'ChIJverifiedFixture']);
  await q("insert into public.organization_members(organization_id,user_id,role) values($1,$2,'manager')",[otherOrg,actor]);
  await asOwner("insert into private.shared_restaurant_establishments values($1,$3,$4),($2,$3,$5)",[est,otherEst,shared,org,otherOrg]);
  await asOwner("insert into private.shared_restaurant_subscriptions values($1,$2,'vi'),($1,$3,'fr')",[shared,org,otherOrg]);
  await launch();
  await expectSqlError(()=>rpc('enqueue_current_report',[otherEst,otherOrg,actor,'fr',crypto.randomUUID(),'gpt-6.1-sol',8]),'REPORT_ALREADY_IN_PROGRESS');
  expect(await q('select * from public.report_generation_requests')).toHaveLength(1);
 });

 it('closes a paid intermediate receipt, keeps the previous publication, and restarts only on a fresh request',async()=>{
  await seedReportWindow(80);
  const previousReport=crypto.randomUUID();
  await q("insert into public.current_report_publications(establishment_id,organization_id,language,report_id,source_run_id,source_created_at,generated_at,scope,document,source_bindings,evidence_bindings,stale,provenance) values($1,$2,'vi',$3,$4,now()-interval '1 day',now()-interval '1 day','{}','{\"state\":\"completed\"}','[]','[]',false,'{}')",[est,org,previousReport,crypto.randomUUID()]);
  const oldIntent=crypto.randomUUID(),run=await launch(oldIntent),batch=await createBatch(run),lot=await saveFirstReceipt(batch);
  await closeAndRead(run.id);
  expect(await rpc('jev_batch_claim',[batch,'late-projector'])).toBeNull();
  expect(await rpc('jev_batch_finish',[batch,'completed',{},{}])).toBe(true);
  expect(await rpc('jev_batch_recover',[])).toBe(0);
  expect(await launch(oldIntent)).toMatchObject({id:run.id,status:'failed'});
  expect(await wakeCount()).toBe(1);
  expect(await q('select report_id from public.current_report_publications')).toEqual([{report_id:previousReport}]);
  expect(await q('select projection,request_count,status from public.analysis_jev_batch_tasks where id=$1',[lot.id])).toEqual([{projection:null,request_count:1,status:'received'}]);

  await fresh(1);
  const next=await launch();
  expect(next.id).not.toBe(run.id);
  expect(next.cursor).toBe(0);
  expect(next.snapshot).not.toHaveProperty('reviews');
  expect(next.snapshot.retention?.review_count).toBe(81);
  expect(next.snapshot.retention_frozen_rows?.some(r=>r.external_review_id==='new-google-0')).toBe(true);
  expect(await q('select shared_jev_version from public.report_generation_requests where source_run_id=$1',[next.id])).toEqual([{shared_jev_version:null}]);
  expect(await wakeCount()).toBe(2);
  const nextBatch=await createBatch(next);
  const firstNewLot=await rpc<BatchTask>('jev_batch_claim',[nextBatch,'restart-first-worker']);
  expect(firstNewLot).toMatchObject({number:1,status:'reserved',request_count:1,receipt:null,projection:null});
  expect(firstNewLot.id).not.toBe(lot.id);
  expect(await rpc('cleanup_manual_report_attempt',[run.id])).toBe('cleaned');
  expect(await rpc('cleanup_manual_report_attempt',[run.id])).toBe('already_cleaned');
  expect(await q('select outcome,input_tokens,output_tokens,attempts from private.provider_attempt_ledger where source_key=$1',[lot.id])).toMatchObject([{outcome:'received',input_tokens:101,output_tokens:202,attempts:1}]);
  expect(await q('select report_id from public.current_report_publications')).toEqual([{report_id:previousReport}]);
  expect(await q('select id from public.analysis_parallel_launch_preparations where current_source_run_id=$1',[run.id])).toHaveLength(0);
 },30000);

 it('claims a restarted report through its frozen corpus before checking live reviews',async()=>{
  await seedReportWindow(80);
  const first=await launch();
  await closeAndRead(first.id);
  const run=await launch(),batch=await createBatch(run);
  expect(await q('select restart_of from private.manual_report_attempts where source_run_id=$1',[run.id])).toEqual([{restart_of:first.id}]);
  expect(await q('select shared_jev_version from public.report_generation_requests where source_run_id=$1',[run.id])).toEqual([{shared_jev_version:null}]);
  await asOwner(`create or replace function public.review_corpus_fingerprint(p_establishment uuid) returns text
   language plpgsql stable set search_path='' as $probe$begin
     raise exception using errcode='57014', message='UNEXPECTED_LIVE_CORPUS_FINGERPRINT';
   end$probe$;`);
  expect(await rpc('jev_batch_claim',[batch,'frozen-restart-worker'])).toMatchObject({number:1,status:'reserved',request_count:1});

  await asOwner('update public.establishments set review_reload_barrier_at=clock_timestamp() where id=$1',[est]);
  await asOwner('update public.report_corpus_scopes set stale=true where source_run_id=$1',[run.id]);
  expect(await rpc('retention_batch_allowed',[batch])).toBe(false);
  expect(await q('select status,error_code from public.analysis_jev_batch_runs where id=$1',[batch])).toEqual([{status:'blocked',error_code:'CORPUS_CHANGED_DURING_GENERATION'}]);
 },30000);

 it('fails an interrupted attempt at the deadline and does not claim another supplier lot',async()=>{
  await seedReportWindow(80);
  const run=await launch(),batch=await createBatch(run),lot=await saveFirstReceipt(batch);
  const [deadline]=await q<{seconds:number}>('select extract(epoch from a.deadline_at-h.created_at)::int seconds from private.manual_report_attempts a join public.historical_report_runs h on h.id=a.source_run_id where a.source_run_id=$1',[run.id]);
  expect(deadline.seconds).toBe(1200);
  await asOwner("update private.manual_report_attempts set deadline_at=clock_timestamp()-interval '1 second' where source_run_id=$1",[run.id]);
  expect(await rpc('jev_batch_claim',[batch,'late-projector'])).toBeNull();
  expect(await q('select id from public.claim_historical_report_jobs($1,2)',[crypto.randomUUID()])).toEqual([]);
  expect(await q('select status,error_code from public.historical_report_runs where id=$1',[run.id])).toEqual([{status:'failed',error_code:'REPORT_ATTEMPT_TIMED_OUT'}]);
  expect(await q('select status,request_count from public.analysis_jev_batch_tasks where id=$1',[lot.id])).toEqual([{status:'received',request_count:1}]);
  expect(await rpc('jev_batch_recover',[])).toBe(0);
 },30000);

 it('marks an invalid native projection failed before it can claim another lot',async()=>{
  await seedReportWindow(80);
  const run=await launch(),batch=await createBatch(run),lot=await saveFirstReceipt(batch);
  expect(await rpc('jev_batch_claim',[batch,'invalid-projector'])).toMatchObject({id:lot.id,status:'received'});
  const problem={error_code:'INVALID_NATIVE_OUTPUT'};
  expect(await rpc('jev_batch_save_projection',[lot.id,'invalid-projector',problem,await directHash(problem),problem.error_code])).toBe(true);
  expect(await q('select status,error_code from public.historical_report_runs where id=$1',[run.id])).toEqual([{status:'failed',error_code:problem.error_code}]);
  expect(await rpc('jev_batch_claim',[batch,'next-lot'])).toBeNull();
  expect(await rpc('jev_batch_recover',[])).toBe(0);
  expect(await q('select request_count from public.analysis_jev_batch_tasks where run_id=$1 order by number',[batch])).toEqual([{request_count:1},{request_count:0}]);
 },30000);

 it('closes the recorded JJ Seafood shape with the prepared targeted script, without stepping the transport',async()=>{
  await seedReportWindow(123);
  const intent=crypto.randomUUID(),run=await launch(intent),batch=await createBatch(run),lot=await saveFirstReceipt(batch);
  await q("update public.historical_report_runs set status='running' where id=$1",[run.id]);
  const script=readFileSync('scripts/sql/close-jj-seafood-report.sql','utf8');
  const operation=script.slice(script.indexOf('do $$'),script.lastIndexOf('commit;'))
   .replace('e9a91e11-0c7a-466f-8a12-3383a4605bb9',run.id)
   .replace('5c9cdcb7-a217-4965-ab95-85f513a9ab0e',intent)
   .replace('10763003-1c00-4ef9-9b32-e6be85912eac',batch)
   .replace('737f98b9-39b1-4351-b77f-9d9c3687762b',lot.id);
  await q("update public.historical_report_runs set lease_until=clock_timestamp()+interval '1 minute' where id=$1",[run.id]);
  await expectSqlError(()=>db.exec(operation),'JJ_REPORT_EXECUTION_ACTIVE');
  await q('update public.historical_report_runs set lease_until=null where id=$1',[run.id]);
  await asOwner(operation);
  await asOwner(operation);
  expect(await q('select status,error_code from public.historical_report_runs where id=$1',[run.id])).toEqual([{status:'failed',error_code:'REPORT_JEV_REFRESH_INTERRUPTED'}]);
  expect(await q('select number,reviews,request_count from public.analysis_jev_batch_tasks where run_id=$1 order by number',[batch])).toEqual([
   {number:1,reviews:50,request_count:1},{number:2,reviews:50,request_count:0},{number:3,reviews:23,request_count:0},
  ]);
  expect(await rpc('cleanup_manual_report_attempt',[run.id])).toBe('cleaned');
  expect(await q('select outcome,attempts from private.provider_attempt_ledger where source_key=$1',[lot.id])).toEqual([{outcome:'received',attempts:1}]);
 },30000);

 it('wakes active JEV work independently of cleanup and refreshes a compatible shared producer for its own consumer',async()=>{
  await seedReportWindow(4);
  const consumer=await launch();
  const {protocol,shared_jev_version}=await sealReport(consumer);
  const rows=protocol.body.source_snapshot.reviews;
  const automatic=await seedAutomaticSource(rows);
  await rpc('jev_shared_allocate',[automatic,await sharedJevIdentities(rows)]);
  await rpc('jev_shared_plan_auto',[automatic,await sharedBatchPlans(rows.map(r=>({review_id:r.id,text:r.analysis_text!})),()=>100)]);
  const run=await queueSealedReport(consumer.id,protocol,shared_jev_version);
  expect(await rpc('jev_shared_refresh',[run])).toBe('shared_wait');

  await asOwner("create or replace function private.cleanup_shared_jev() returns void language plpgsql as $$begin raise exception 'CLEANUP_MUST_RUN_SEPARATELY';end$$");
  await q('truncate public.test_dispatch');
  expect(await rpc('jev_batch_recover',[])).toBe(2);
  expect(await q('select id from public.test_dispatch order by id')).toEqual([automatic,run].sort().map(id=>({id})));

  const lot=await saveFirstReceipt(automatic);
  const received=await rpc<BatchTask>('jev_batch_claim',[automatic,'shared-projector']);
  const projection=await validateBatchTask((await batchSqlPort.load(automatic)).run,received);
  await q('truncate public.test_dispatch');
  expect(await rpc('jev_batch_save_projection',[lot.id,'shared-projector',projection,await directHash(projection),null])).toBe(true);
  expect(await q('select stage from public.analysis_jev_batch_runs where id=$1',[run])).toEqual([{stage:'shared_wait'}]);
  expect(await q('select id from public.test_dispatch order by id')).toEqual([automatic,run].sort().map(id=>({id})));
  expect(await rpc('jev_shared_refresh',[run])).toBe('prepare_evidence');
  expect(await rpc('jev_shared_refresh',[automatic])).toBe('completed');
  expect((await rpc<{state:string}[]>('jev_shared_read',[consumer.id])).every(item=>item.state==='ready')).toBe(true);
  expect(await q('select sum(request_count)::int n from public.analysis_jev_batch_tasks')).toEqual([{n:1}]);
 },30000);

 it('a failed cleanup and a failed wake leave the publication accessible and a later targeted cleanup works',async()=>{
  await seedReportWindow(80);
  const run=await launch();
  await q("select set_config('test.fail_report_wake','on',true)");
  await checkFrozenReport(run,80,1,80,true);
  const before=await rpc('read_current_report_publication',[est,'vi']);
  await asOwner("create function private.test_cleanup_failure() returns trigger language plpgsql as $$begin raise exception 'TEST_CLEANUP_FAILURE';end$$");
  await asOwner("create trigger test_cleanup_failure before delete on public.analysis_jev_batch_tasks for each row execute function private.test_cleanup_failure()");
  await expectSqlError(()=>rpc('cleanup_manual_report_attempt',[run.id]),'TEST_CLEANUP_FAILURE');
  expect(await rpc('read_current_report_publication',[est,'vi'])).toEqual(before);
  expect(await q('select status from public.historical_report_runs where id=$1',[run.id])).toEqual([{status:'completed'}]);
  const next=await launch();expect(next.id).not.toBe(run.id);
  await asOwner('drop trigger test_cleanup_failure on public.analysis_jev_batch_tasks');
  await q("select set_config('test.fail_report_wake','off',true)");
  expect(await rpc('wake_due_manual_report_cleanup',[])).toBe(1);
  expect(await rpc('cleanup_manual_report_attempt',[run.id])).toBe('cleaned');
  expect(await rpc('read_current_report_publication',[est,'vi'])).toEqual(before);
 },90000);

 it('defers removal while another consumer still relies on a task of this attempt',async()=>{
  await seedReportWindow(80);
  const run=await launch(),batch=await createBatch(run),lot=await saveFirstReceipt(batch),other=crypto.randomUUID();
  const [shared]=await q<{identity_sha256:string;source_review_id:string}>('select identity_sha256,source_review_id from private.shared_jev_analyses where task_id=$1 limit 1',[lot.id]);
  await q("insert into private.shared_jev_consumers values($1,$2,$3,clock_timestamp()+interval '1 hour')",[other,shared.source_review_id,shared.identity_sha256]);
  await closeAndRead(run.id);
  const before=await q('select * from private.shared_jev_consumers where consumer_id=$1',[other]);
  expect(await rpc('cleanup_manual_report_attempt',[run.id])).toBe('shared_dependency');
  expect(await q('select * from private.shared_jev_consumers where consumer_id=$1',[other])).toEqual(before);
  expect(await q('select status,request_count from public.analysis_jev_batch_tasks where id=$1',[lot.id])).toEqual([{status:'received',request_count:1}]);
  await q('delete from private.shared_jev_consumers where consumer_id=$1',[other]);
  await asOwner('update private.manual_report_attempts set cleanup_due_at=now() where source_run_id=$1',[run.id]);
  expect(await rpc('cleanup_manual_report_attempt',[run.id])).toBe('cleaned');
  expect(await q('select outcome,input_tokens from private.provider_attempt_ledger where source_key=$1',[lot.id])).toMatchObject([{outcome:'received',input_tokens:101}]);
 },30000);
});

it('deduplicates Google ids and computes the fingerprint from the frozen as-of selection',async()=>{
 await seedReportWindow(80);
 await q(`insert into public.reviews(organization_id,establishment_id,external_review_id,rating,original_text,
   original_language,published_at,updated_at)
   values($1,$2,'window-1 ',4,'Une version corrigée du même avis','fr','2020-01-02',now()+interval '1 minute')`,[org,est]);
 const current=await rpc<HistoricalJob['snapshot']>('freeze_recent_review_source',[est,org,'fr',new Date().toISOString()]);
 expect(current.retention?.review_count).toBe(80);
 expect(current.retention_frozen_rows?.filter(r=>r.external_review_id?.trim()==='window-1').map(r=>r.original_text))
  .toEqual(['Une version corrigée du même avis']);
 expect(current.retention?.fingerprint).toBe(await rpc('review_corpus_fingerprint',[est]));
 const past=await rpc<HistoricalJob['snapshot']>('freeze_recent_review_source',[est,org,'fr','2020-03-01T00:00:00Z']);
 expect(past.retention?.review_count).toBe(40);
 expect(past.retention?.period_end.slice(0,10)).toBe('2020-02-10');
 await q("delete from public.reviews where published_at>'2020-03-01T00:00:00Z'");
 expect(past.retention?.fingerprint).toBe(await rpc('review_corpus_fingerprint',[est]));
},20000);
const counts=async()=> (await q<{v:{new_reviews:number;negative_reviews:number;threshold_met:boolean;reference_usable:boolean}}>("select private.report_refresh_counts($1,'vi') v",[est]))[0].v;
const triggerAuto=async()=> (await q<{v:string}>("select private.maybe_refresh_report($1,'vi') v",[est]))[0].v;
it.each([[2,2,false],[3,3,true],[24,2,false],[25,1,true],[25,0,true],[25,3,true],[8,3,true]])('automatic thresholds: %i new / %i low-star, including textless',async(n,neg,met)=>{
 await autoReference();await fresh(n,neg);expect(await counts()).toMatchObject({new_reviews:n,negative_reviews:neg,threshold_met:met});
 expect(await triggerAuto()).toBe(met?'enqueued':'below_threshold');
 expect((await q("select * from public.report_generation_requests where origin='automatic_thresholds'")).length).toBe(met?1:0);
 expect(await q('select * from public.analysis_jev_batch_tasks')).toHaveLength(0);
});
it('uses Google IDs across duplicate/internal-ID changes; text edits and identical reload are not new',async()=>{
 const s=await autoReference(2);await q('update public.reviews set id=$1,original_text=$2 where id=$3',[crypto.randomUUID(),'Changed',s.rows[0].id]);
 await q("insert into public.reviews(id,organization_id,establishment_id,external_review_id,rating,requires_attention,historical_import,published_at) values($1,$2,$3,$4,1,true,true,clock_timestamp()-interval '1 hour') on conflict(establishment_id,external_review_id) do nothing",[crypto.randomUUID(),org,est,s.rows[1].external_review_id]);
 expect(await counts()).toMatchObject({new_reviews:0,negative_reviews:0});
});
it('excludes novelty rotated out of the latest 150 before the trigger',async()=>{
 await autoReference(150);const ids=await fresh(25,2);await q("update public.reviews set published_at='2025-01-01' where id=$1",[ids[24]]);
 expect(await counts()).toMatchObject({new_reviews:24,negative_reviews:2,threshold_met:false});expect(await triggerAuto()).toBe('below_threshold');
});
it('manual and automatic share the same enqueue in both orders, including reconnect/double trigger',async()=>{
 await autoReference();await fresh(25,3);
 const a=await rpc<{id:string}>('enqueue_current_report',[est,org,actor,'vi',crypto.randomUUID(),'gpt-6.1-sol',8]);
 expect(await triggerAuto()).toBe('joined');expect(await triggerAuto()).toBe('already_authorized');
 const b=await rpc<{id:string}>('enqueue_current_report',[est,org,actor,'vi',crypto.randomUUID(),'gpt-6.1-sol',8]);expect(b.id).toBe(a.id);
 expect((await q("select * from public.historical_report_runs where status='queued'")).length).toBe(1);
});
it('a manual click joins an automatic request and retains pinned origin/version',async()=>{
 await autoReference();await fresh(25);expect(await triggerAuto()).toBe('enqueued');
 const a=(await q<{source_run_id:string}>("select * from public.report_generation_requests where origin='automatic_thresholds'"))[0];
 const b=await rpc<{id:string}>('enqueue_current_report',[est,org,actor,'vi',crypto.randomUUID(),'gpt-6.1-sol',8]);expect(b.id).toBe(a.source_run_id);
 expect(await q("select * from public.report_generation_requests where shared_jev_version='shared-jev-initial-v1' and origin='automatic_thresholds'")).toHaveLength(1);
});
it('failed or unknown automatic work keeps reference/counts and never authorizes a paid retry',async()=>{
 const s=await autoReference();await fresh(25);expect(await triggerAuto()).toBe('enqueued');
 await db.exec("update public.historical_report_runs set status='failed',error_code='REPORT_PREVIOUS_OUTCOME_UNCERTAIN' where status='queued'");
 expect(await triggerAuto()).toBe('already_authorized');expect(await counts()).toMatchObject({new_reviews:25});
 expect((await q<{report_id:string}>('select report_id from public.current_report_publications'))[0].report_id).toBe(s.report);
 const state=await rpc<{state:string}>('read_report_refresh_state',[est,'vi']);expect(state.state).toBe('failed');
});
it('publication covers only its frozen Google IDs and keeps arrivals during generation',async()=>{
 await autoReference();const first=await fresh(25);expect(await triggerAuto()).toBe('enqueued');
 const a=(await q<{source_run_id:string}>("select * from public.report_generation_requests where origin='automatic_thresholds'"))[0];
 const later=crypto.randomUUID();await q("insert into public.reviews(id,organization_id,establishment_id,external_review_id,rating,requires_attention,historical_import,published_at) values($1,$2,$3,'arrived-during-generation',1,true,true,clock_timestamp())",[later,org,est]);
 const bindings=(await q<{id:string;external_review_id:string}>('select id,external_review_id from public.reviews where id<>$1',[later])).map(r=>({id:r.id,google_review_id_sha256:null}));
 await q("update public.current_report_publications set report_id=$1,source_run_id=$2,scope=jsonb_set(scope,'{review_count}',to_jsonb($3::int)),source_bindings=$4,stale=true,stale_reason='CORPUS_CHANGED'",[crypto.randomUUID(),a.source_run_id,bindings.length,bindings]);
 expect(first).toHaveLength(25);expect(await counts()).toMatchObject({new_reviews:1,negative_reviews:1});
 await q("update public.historical_report_runs set status='completed' where id=$1",[a.source_run_id]);expect(await triggerAuto()).toBe('below_threshold');
});
it('enqueues remaining threshold arrivals only after the published source closes, once',async()=>{
 await autoReference();const first=await fresh(25);expect(await triggerAuto()).toBe('enqueued');
 const a=(await q<{source_run_id:string}>("select source_run_id from public.report_generation_requests where origin='automatic_thresholds'"))[0];
 const bindings=await q<{id:string}>('select id from public.reviews');
 for(let i=0;i<25;i++)await q("insert into public.reviews(id,organization_id,establishment_id,external_review_id,rating,published_at) values($1,$2,$3,$4,5,clock_timestamp())",[crypto.randomUUID(),org,est,'later-'+i]);
 await q("update public.current_report_publications set report_id=$1,source_run_id=$2,scope=jsonb_set(scope,'{review_count}',to_jsonb($3::int)),source_bindings=$4",[crypto.randomUUID(),a.source_run_id,bindings.length,bindings]);
 expect(first).toHaveLength(25);expect(await counts()).toMatchObject({new_reviews:25});
 expect(await q("select * from public.historical_report_runs where status='queued'")).toHaveLength(1);
 await q("update public.historical_report_runs set status='completed' where id=$1",[a.source_run_id]);
 expect(await q("select * from public.historical_report_runs where status='queued'")).toHaveLength(1);
 expect(await q("select * from public.report_generation_requests where origin='automatic_thresholds'")).toHaveLength(2);
 expect(await triggerAuto()).toBe('already_authorized');
});
it('no usable reference, purged reference, or missing Google identity keeps first generation manual',async()=>{
 await db.exec('update private.automatic_report_runtime set enabled=true');await fresh(25,3);expect(await triggerAuto()).toBe('manual_reference_required');
 await autoReference(2);await q("update private.report_review_coverage set usable=false,missing_ids=1");expect(await triggerAuto()).toBe('manual_reference_required');
 await db.exec('delete from public.current_report_publications');expect(await triggerAuto()).toBe('manual_reference_required');
 expect(await q("select * from public.report_generation_requests where origin='automatic_thresholds'")).toHaveLength(0);
});
it('read state has no enqueue/dispatch and private counters are inaccessible to browser roles',async()=>{
 await autoReference();await fresh(25);const before=await q('select * from public.test_dispatch');await rpc('read_report_refresh_state',[est,'vi']);expect(await q('select * from public.test_dispatch')).toEqual(before);
 const grants=await q<{v:boolean}>("select has_function_privilege('authenticated','public.read_report_refresh_state(uuid,text)','execute') v");expect(grants[0].v).toBe(false);
 await db.exec('set local role authenticated');await expect(rpc('read_report_refresh_state',[est,'vi'])).rejects.toThrow();
});
it('retires a check whose reference disappeared during reload without starting a first report',async()=>{
 await autoReference();await fresh(25);await db.exec("insert into private.automatic_report_checks values('"+est+"','vi');delete from public.current_report_publications");
 expect(await triggerAuto()).toBe('manual_reference_required');expect(await q('select * from private.automatic_report_checks')).toHaveLength(0);
 expect(await q('select * from private.automatic_report_attempts')).toHaveLength(0);
});
it('retires an already-consumed check while retaining the durable no-retry fence',async()=>{
 await autoReference();await fresh(25);expect(await triggerAuto()).toBe('enqueued');
 await db.exec("update public.historical_report_runs set status='failed' where status='queued'");
 await q("insert into private.automatic_report_checks values($1,'vi')",[est]);
 expect(await triggerAuto()).toBe('already_authorized');expect(await q('select * from private.automatic_report_checks')).toHaveLength(0);
 expect(await q("select * from private.automatic_report_attempts where state='blocked'")).toHaveLength(1);
});
it('coalesces unplanned same-language sync comments without delaying a lone comment or overwriting a racing preparation',async()=>{
 await autoReference(2);const ids=await fresh(3);await q("update public.reviews set original_text='Synthetic new comment',original_language='vi' where id=any($1)",[ids]);
 const job=async(slice:string[],language='vi')=>{const id=crypto.randomUUID();await q("insert into public.review_sync_jobs(id,organization_id,establishment_id,status,collection_language) values($1,$2,$3,'completed',$4)",[id,org,est,language]);return (await q<{id:string}>('select private.enqueue_new_review_jev($1,$2) id',[id,slice]))[0].id;};
 const first=await job(ids.slice(0,1));const [old]=await q<{snapshot:Parameters<typeof automaticJevSnapshot>[0];snapshot_sha256:string}>('select snapshot,snapshot_sha256 from public.analysis_jev_batch_runs where id=$1',[first]);
 expect(await job(ids.slice(1))).toBe(first);
 const before=await automaticJevSnapshot(old.snapshot);expect(await rpc('jev_shared_normalize_auto',[first,before,await directHash(before),old.snapshot_sha256])).toBe(false);
 const [merged]=await q<{snapshot:Parameters<typeof automaticJevSnapshot>[0];snapshot_sha256:string}>('select snapshot,snapshot_sha256 from public.analysis_jev_batch_runs where id=$1',[first]);expect(merged.snapshot.reviews).toHaveLength(3);
 const normalized=await automaticJevSnapshot(merged.snapshot);expect(await rpc('jev_shared_normalize_auto',[first,normalized,await directHash(normalized),merged.snapshot_sha256])).toBe(true);
 expect(await job([ids[0]],'fr')).not.toBe(first);expect(await q('select * from public.analysis_jev_batch_tasks')).toHaveLength(0);
});
it('plans a single available textual comment immediately with the unchanged native batch planner',async()=>{
 const auto=await source(1,'auto');const refs=await allocate(auto);expect(sharedMissingIds(refs)).toEqual([auto.rows[0].id]);
 const plans=await sharedBatchPlans(auto.rows.map(r=>({review_id:r.id,text:r.analysis_text})),()=>100);expect(plans).toHaveLength(1);expect(plans[0].reviews).toBe(1);
 expect(await rpc('jev_shared_plan_auto',[auto.id,plans])).toBe(true);expect(await rpc('jev_batch_claim_sol',[auto.id,'forbidden'])).toBe(false);
});
it('does not automatically authorize a report in a departed account language or after removal of authority',async()=>{
 await autoReference();await fresh(25);await q("update public.profiles set preferred_language='fr'");expect(await triggerAuto()).toBe('not_eligible');
 await q("update public.profiles set preferred_language='vi'");await db.exec('delete from public.organization_members');expect(await triggerAuto()).toBe('not_eligible');
 expect(await q('select * from private.automatic_report_attempts')).toHaveLength(0);
});
async function seedAutomaticSource(rows:unknown[],id=crypto.randomUUID()){
 const snapshot={reviews:rows},hash=await directHash(snapshot);
 await q("insert into public.analysis_jev_batch_runs(id,organization_id,establishment_id,purpose,shared_jev_version,policy_epoch,sync_job_id,stage,status,armed,expires_at,snapshot,snapshot_sha256,template,manifest,manifest_sha256,source_manifest_sha256,authorization_evidence,max_new_jev_calls) select $1,$2,$3,'new_reviews',$4,epoch,$5,'auto_plan','running',true,clock_timestamp()+interval '24 hours',$6,$7,'{}','{}',$8,$8,'local simulation',0 from public.review_corpus_policy",[id,org,est,SHARED_JEV_VERSION,crypto.randomUUID(),snapshot,hash,await directHash({})]);
 return id;
}
async function source(n=4,mode='manual'){
 const rows=await Promise.all(Array.from({length:n},async(_,i)=>({id:crypto.randomUUID(),google_review_id:'google-'+i,organization_id:org,establishment_id:est,
  analysis_text:'Original '+i,original_text:'Original '+i,original_language:'vi',external_review_id:'google-'+i,rating:i%5+1,review_context:null,review_detailed_rating:null,published_at:null,
  analysis_text_sha256:await analysisTextSha256('Original '+i),analysis_language:'vi',analysis_source:'original_target',translation_provenance:{}})));
 const id=crypto.randomUUID(),snapshot={reviews:rows},hash=await directHash(snapshot);
 if(mode==='manual'){
  await q("insert into public.historical_report_runs(id,organization_id,establishment_id,language,status,created_at) values($1,$2,$3,'vi','running',clock_timestamp())",[id,org,est]);
  await q("insert into public.report_corpus_scopes(source_run_id,organization_id,establishment_id,policy_epoch,review_count,review_ids,fingerprint) select $1,$2,$3,epoch,$4,$5,'fixture' from public.review_corpus_policy",[id,org,est,n,rows.map(r=>r.id)]);
  await q("insert into public.report_generation_requests(id,organization_id,establishment_id,authority_user_id,language,engine,jev_transport,source_run_id) values($1,$2,$3,$4,'vi','jev_sol_v2','batch_initial_v1',$5)",[crypto.randomUUID(),org,est,actor,id]);
  await q('insert into public.analysis_parallel_launch_preparations(id,current_source_run_id,body,sha256) values($1,$2,$3,$4)',[crypto.randomUUID(),id,{source_snapshot:snapshot},hash]);
 }else await seedAutomaticSource(rows,id);
 return {id,rows,snapshot};
}
async function allocate(s:Awaited<ReturnType<typeof source>>){return await rpc<{review_id:string;owned:boolean;state:string;task_id:string|null}[]>('jev_shared_allocate',[s.id,await sharedJevIdentities(s.rows)]);}
async function manualQueue(s:Awaited<ReturnType<typeof source>>){
 const [{generation_id}]=await q<{generation_id:string}>('select generation_id from public.historical_report_runs where id=$1',[s.id]);
 const [{id:request_id}]=await q<{id:string}>('select id from public.report_generation_requests where source_run_id=$1',[s.id]);
 const job={id:s.id,generation_id,organization_id:org,establishment_id:est,engine:'jev_sol_v2',shared_jev_version:SHARED_JEV_VERSION,request_id,requested_by:actor,language:'vi',
  evidence_selector_version:MIXED_SELECTOR_VERSION,evidence_selector_sha256:(await evidenceSelectorBinding(MIXED_SELECTOR_VERSION)).sha256,
  snapshot:{reviews:s.rows,base:{organization_id:org,establishment_id:est,stored_reviews_count:s.rows.length,source_fingerprint:'fixture'}}} as unknown as HistoricalJob;
 const p=await currentReportProtocol(job);await q('update public.analysis_parallel_launch_preparations set body=$1,sha256=$2 where current_source_run_id=$3',[p.body,p.sha256,s.id]);
 const a=await allocate(s),m=await currentBatchManifest(p,()=>100,{missing_ids:sharedMissingIds(a)});
 return {run:await rpc<string>('jev_batch_create_current',[s.id,m.body,m.sha256]),manifest:m};
}
it('installs without enqueuing work or modifying any supplier receipt',async()=>{
 expect(await q('select * from public.test_dispatch')).toEqual([]);expect(await q('select * from private.shared_jev_analyses')).toEqual([]);
 for(const role of ['anon','authenticated'])for(const fn of ['jev_shared_allocate(uuid,jsonb)','jev_shared_read(uuid)','jev_shared_progress(uuid)','jev_shared_plan_auto(uuid,jsonb)','jev_shared_refresh(uuid)'])expect((await q('select has_function_privilege($1,$2,\'execute\') ok',[role,'public.'+fn]))[0].ok).toBe(false);
});
it('146 saved plus 4 new analyses plans exactly four; all saved plans zero',async()=>{
 const s=await source(150),a=await allocate(s);expect(sharedMissingIds(a)).toHaveLength(150);
 // Explicit simulation of validated native saved classifications, not quality proof.
 await q("update private.shared_jev_analyses set state='ready',result='{}',result_sha256=public.jls_restaurant_hash('{}') where google_review_id not in('google-146','google-147','google-148','google-149')");
 expect(sharedMissingIds(await allocate(s))).toHaveLength(4);
 await q("update private.shared_jev_analyses set state='ready',result='{}',result_sha256=public.jls_restaurant_hash('{}')");
 expect(sharedMissingIds(await allocate(s))).toEqual([]);
 expect(await rpc('jev_shared_progress',[s.id])).toEqual({completed_reviews:150,total_reviews:150,unknown_reviews:0,failed_reviews:0});
});
it('coordinates automatic/manual consumers on the same Google IDs without a second owner',async()=>{
 const auto=await source(4,'auto');expect(sharedMissingIds(await allocate(auto))).toHaveLength(4);
 const manual=await source(4);expect(sharedMissingIds(await allocate(manual))).toEqual([]);
 expect((await q('select count(*)::int n from private.shared_jev_analyses'))[0].n).toBe(4);
 const plans=await sharedBatchPlans(auto.rows.map(r=>({review_id:r.id,text:r.analysis_text})),()=>100);
 expect(await rpc('jev_shared_plan_auto',[auto.id,plans])).toBe(true);
 expect(await rpc('jev_shared_plan_auto',[auto.id,plans])).toBe(true);
 expect((await q('select count(*)::int n from public.analysis_jev_batch_tasks'))[0].n).toBe(1);
 expect(await rpc('jev_batch_claim_sol',[auto.id,'worker'])).toBe(false);
});
it('unknown or failed attempts block future consumers and are not silently submitted again',async()=>{
 const first=await source();await allocate(first);await q("update private.shared_jev_analyses set state='unknown'");
 const second=await source();expect(()=>sharedMissingIds([])).not.toThrow();
 expect(()=>sharedMissingIds([])).not.toThrow();const rows=await allocate(second);expect(()=>sharedMissingIds(rows)).toThrow('SHARED_JEV_PREVIOUS_ATTEMPT_BLOCKED');
 expect(await q('select * from public.analysis_jev_batch_tasks')).toEqual([]);
});
it('keeps an active frozen generation valid across rotation, but rejects a reload barrier',async()=>{
 const s=await source();await allocate(s);await q("update public.report_corpus_scopes set stale=true,stale_reason='CORPUS_CHANGED'");
 expect((await q('select private.shared_jev_frozen_allowed($1) ok',[s.id]))[0].ok).toBe(true);
 expect((await q("select private.retention_retire_source($1,'CORPUS_REVIEW_REMOVED') ok",[s.id]))[0].ok).toBe(false);
 await q("update public.establishments set review_reload_barrier_at=clock_timestamp()+interval '1 second' where id=$1",[est]);
 await expect(allocate(s)).rejects.toThrow('SHARED_JEV_CONSUMER_OBSOLETE');
});
it('uses only text and exact source-language policy, with Google translations but no internal translation',async()=>{
 const raw={organization_id:org,establishment_id:est,language:'fr' as const,reviews:[{id:crypto.randomUUID(),external_review_id:'en',original_text:'Good',original_language:'en',review_translations:[{language:'fr',translated_text:'Bien',source_text_sha256:await analysisTextSha256('Good')}]},{id:crypto.randomUUID(),external_review_id:'empty',original_text:null,text:null}]};
 const s=await automaticJevSnapshot(raw);expect(s.reviews).toHaveLength(1);expect(s.reviews[0].analysis_text).toBe('Bien');expect(s.reviews[0].analysis_language).toBe('fr');
});
it('manual full queue creates zero native tasks when all compatible classifications are saved',async()=>{
 const s=await source();await allocate(s);await q("update private.shared_jev_analyses set state='ready',result='{}',result_sha256=public.jls_restaurant_hash('{}')");
 const {run,manifest}=await manualQueue(s);expect(manifest.body.plans).toHaveLength(0);
 expect(await q('select stage,max_new_jev_calls from public.analysis_jev_batch_runs where id=$1',[run])).toEqual([{stage:'prepare_evidence',max_new_jev_calls:0}]);
 expect(await q('select * from public.analysis_jev_batch_tasks')).toEqual([]);
 expect(await rpc('jev_batch_create_current',[s.id,manifest.body,manifest.sha256])).toBe(run);
});
it('automatic producer completes saved native projection, wakes manual consumer, and never creates a report itself',async()=>{
 const auto=await source(4,'auto');await allocate(auto);await rpc('jev_shared_plan_auto',[auto.id,await sharedBatchPlans(auto.rows.map(r=>({review_id:r.id,text:r.analysis_text})),()=>100)]);
 const manual=await source(4),{run:manualRun}=await manualQueue(manual);
 expect(await q('select stage from public.analysis_jev_batch_runs where id=$1',[manualRun])).toEqual([{stage:'shared_wait'}]);
 expect((await q('select count(*)::int n from public.analysis_parallel_reports'))[0].n).toBe(1);
 const t=await rpc<BatchTask>('jev_batch_claim',[auto.id,'worker']);expect(t.status).toBe('reserved');
 expect(await rpc('jev_batch_claim',[auto.id,'worker-duplicate'])).toBeNull();
 const raw=JSON.stringify(mockBatchJevResponse(JSON.parse(t.request_wire))),receipt={request_sha256:t.request_sha256,http_status:200,error:null,raw_response_text:raw,raw_response_sha256:await analysisTextSha256(raw),served_model:'jev-1.13.0',usage:{input_tokens:101,output_tokens:202},duration_ms:3};
 expect(await rpc('jev_batch_receive',[t.id,'worker',receipt,await directHash(receipt)])).toBe(true);
 const received=await rpc<BatchTask>('jev_batch_claim',[auto.id,'projector']),[br]=await q<BatchRun>('select * from public.analysis_jev_batch_runs where id=$1',[auto.id]);
 const projection=await validateBatchTask(br,received);
 expect(await rpc('jev_batch_save_projection',[t.id,'projector',projection,await directHash(projection),null])).toBe(true);
 expect(await rpc('jev_batch_save_projection',[t.id,'projector',projection,await directHash(projection),null])).toBe(true);
 expect(await q('select status,armed,sol_request_count from public.analysis_jev_batch_runs where id=$1',[auto.id])).toEqual([{status:'completed',armed:false,sol_request_count:0}]);
 expect(await q('select stage from public.analysis_jev_batch_runs where id=$1',[manualRun])).toEqual([{stage:'prepare_evidence'}]);
 expect((await rpc<{state:string}[]>('jev_shared_read',[manual.id])).every(x=>x.state==='ready')).toBe(true);
 expect((await q('select sum(request_count)::int n from public.analysis_jev_batch_tasks'))[0].n).toBe(1);
});
it('manual wins the same identity first; automatic then waits without creating native tasks',async()=>{
 const manual=await source(4),{run}=await manualQueue(manual);const auto=await source(4,'auto');
 expect(sharedMissingIds(await allocate(auto))).toEqual([]);expect(await rpc('jev_shared_plan_auto',[auto.id,[]])).toBe(true);
 expect(await q('select stage,max_new_jev_calls from public.analysis_jev_batch_runs where id=$1',[auto.id])).toEqual([{stage:'shared_wait',max_new_jev_calls:0}]);
 expect((await q('select count(*)::int n from public.analysis_jev_batch_tasks where run_id=$1',[run]))[0].n).toBe(1);
 expect((await q('select count(*)::int n from public.analysis_jev_batch_tasks'))[0].n).toBe(1);
});
it('records an unknown attempt once; late saved response can be validated without rearming or republishing',async()=>{
 const auto=await source(2,'auto');await allocate(auto);await rpc('jev_shared_plan_auto',[auto.id,await sharedBatchPlans(auto.rows.map(r=>({review_id:r.id,text:r.analysis_text})),()=>100)]);
 const t=await rpc<BatchTask>('jev_batch_claim',[auto.id,'worker']);
 await q("update public.analysis_jev_batch_tasks set lease_until=now()-interval '1 minute' where id=$1",[t.id]);
 expect(await rpc('jev_batch_claim',[auto.id,'duplicate'])).toBeNull();await rpc('jev_shared_refresh',[auto.id]);
 expect((await q('select state from private.shared_jev_analyses')).every(x=>x.state==='unknown')).toBe(true);
 const raw=JSON.stringify(mockBatchJevResponse(JSON.parse(t.request_wire))),receipt={request_sha256:t.request_sha256,http_status:200,error:null,raw_response_text:raw,raw_response_sha256:await analysisTextSha256(raw),served_model:'jev-1.13.0',usage:{input_tokens:101,output_tokens:202},duration_ms:3};
 expect(await rpc('jev_batch_receive',[t.id,'worker',receipt,await directHash(receipt)])).toBe(true);
 const received=await rpc<BatchTask>('jev_shared_claim_saved',[auto.id,'late-projector']),[br]=await q<BatchRun>('select * from public.analysis_jev_batch_runs where id=$1',[auto.id]);
 const projection=await validateBatchTask(br,received);await rpc('jev_batch_save_projection',[t.id,'late-projector',projection,await directHash(projection),null]);
 expect((await q('select state from private.shared_jev_analyses')).every(x=>x.state==='ready')).toBe(true);
 expect(await q('select status,armed,sol_request_count from public.analysis_jev_batch_runs where id=$1',[auto.id])).toEqual([{status:'blocked',armed:false,sol_request_count:0}]);
 expect(await q('select request_count from public.analysis_jev_batch_tasks')).toEqual([{request_count:1}]);expect(await q('select * from public.analysis_parallel_reports')).toEqual([]);
});
it('queues only newly saved text on a successful sync and normalizes it before native planning',async()=>{
 const ids=[crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID()],job=crypto.randomUUID();
 await q("insert into public.review_sync_jobs(id,organization_id,establishment_id,status,collection_language) values($1,$2,$3,'completed','fr')",[job,org,est]);
 for(const [i,id] of ids.entries())await q('insert into public.reviews(id,organization_id,establishment_id,external_review_id,rating,requires_attention,requires_ai_analysis,original_text,original_language,published_at) values($1,$2,$3,$4,$5,true,true,$6,\'en\',clock_timestamp())',[id,org,est,'external-'+i,i+1,i===2?'':'Good '+i]);
 const [queued]=await q<{id:string}>('select private.enqueue_new_review_jev($1,$2) id',[job,ids]);
 expect(queued.id).toBeTruthy();expect(await q('select * from public.analysis_parallel_reports')).toEqual([]);
 const [b]=await q<{snapshot:Parameters<typeof automaticJevSnapshot>[0]}>('select snapshot from public.analysis_jev_batch_runs where id=$1',[queued.id]);
 expect(b.snapshot.reviews).toHaveLength(2);
 const normalized=await automaticJevSnapshot(b.snapshot);expect(await rpc('jev_shared_normalize_auto',[queued.id,normalized,await directHash(normalized)])).toBe(true);
 const refs=await sharedJevIdentities(normalized.reviews);expect(await rpc('jev_shared_allocate',[queued.id,refs])).toHaveLength(2);
 const plans=await sharedBatchPlans(normalized.reviews.map(r=>({review_id:r.id,text:r.analysis_text})),()=>100);
 expect(await rpc('jev_shared_plan_auto',[queued.id,plans])).toBe(true);
 await q('select private.enqueue_new_review_jev($1,$2)',[job,ids]);expect((await q('select count(*)::int n from public.analysis_jev_batch_runs'))[0].n).toBe(1);
 expect((await q('select count(*)::int n from public.reviews'))[0].n).toBe(3);
});
it('a partial native result fails all consumers without changing existing classifications or retrying',async()=>{
 const auto=await source(4,'auto');await allocate(auto);await rpc('jev_shared_plan_auto',[auto.id,await sharedBatchPlans(auto.rows.map(r=>({review_id:r.id,text:r.analysis_text})),()=>100)]);
 const t=await rpc<BatchTask>('jev_batch_claim',[auto.id,'worker']),receipt={request_sha256:t.request_sha256,raw_response_text:'{}',http_status:200};
 await rpc('jev_batch_receive',[t.id,'worker',receipt,await directHash(receipt)]);
 const received=await rpc<BatchTask>('jev_batch_claim',[auto.id,'validator']);
 expect(received.id).toBe(t.id);await rpc('jev_batch_save_projection',[t.id,'validator',{error_code:'BATCH_INCOMPLETE'},await directHash({error_code:'BATCH_INCOMPLETE'}),'BATCH_INCOMPLETE']);
 expect((await q('select state from private.shared_jev_analyses')).every(x=>x.state==='failed')).toBe(true);
 expect(await rpc('jev_batch_claim',[auto.id,'retry'])).toBeNull();expect(await rpc('jev_batch_claim_sol',[auto.id,'sol'])).toBe(false);
 expect(await q('select request_count from public.analysis_jev_batch_tasks')).toEqual([{request_count:1}]);
});
it('invalidates just changed review inputs and pins the feature choice across a future setting change',async()=>{
 const s=await source(4);await allocate(s);const changed=await source(4);changed.rows[1].analysis_text+=' edited';changed.rows[1].analysis_text_sha256=await analysisTextSha256(changed.rows[1].analysis_text);
 changed.rows[2].analysis_language='fr';await q('update public.analysis_parallel_launch_preparations set body=$1 where current_source_run_id=$2',[{source_snapshot:{reviews:changed.rows}},changed.id]);
 const a=await allocate(changed);expect(sharedMissingIds(a)).toHaveLength(2);expect((await q('select count(*)::int n from private.shared_jev_analyses'))[0].n).toBe(6);
 await q('update private.shared_jev_runtime set enabled=false');expect((await q('select shared_jev_version from public.report_generation_requests where source_run_id=$1',[s.id]))[0].shared_jev_version).toBe(SHARED_JEV_VERSION);
});
it('retains a dated publication on a changed corpus and refuses publication across a reset epoch',async()=>{
 const s=await source(),[scope]=await q('select * from public.report_corpus_scopes where source_run_id=$1',[s.id]);
 const now=new Date().toISOString(),report={id:crypto.randomUUID(),state:'completed',controls:{technical_checks_passed:true,evidence:[]},derived_report:{report:{categories:[],positive_aspects:[],negative_aspects:[],recommendations:[]}},
  generated_at:now,created_at:now,current_source_run_id:s.id,organization_id:org,establishment_id:est,language:'vi',configuration_version:'jev-multi-review-initial-v1',source_reviews:s.rows,statistics:{scope:{source_reviews:4}},source_report:{},usage:{}};
 await q("update public.report_corpus_scopes set stale=true,stale_reason='CORPUS_CHANGED' where source_run_id=$1",[s.id]);
 expect((await q('select private.store_current_report_publication($1,$2,$3,false) ok',[report,{...scope,stale:true},now]))[0].ok).toBe(true);
 const before=await q('select report_id,stale,document,source_bindings from public.current_report_publications');expect(before[0].stale).toBe(true);
 await q('update public.review_corpus_policy set epoch=gen_random_uuid()');
 expect((await q('select private.store_current_report_publication($1,$2,$3,false) ok',[{...report,id:crypto.randomUUID()},scope,now]))[0].ok).toBe(false);
 expect(await q('select report_id,stale,document,source_bindings from public.current_report_publications')).toEqual(before);
});
it('expires temporary automatic input and retains a content-free unknown-attempt fence and native ledger',async()=>{
 const auto=await source(2,'auto');await allocate(auto);await rpc('jev_shared_plan_auto',[auto.id,await sharedBatchPlans(auto.rows.map(r=>({review_id:r.id,text:r.analysis_text})),()=>100)]);
 const t=await rpc<BatchTask>('jev_batch_claim',[auto.id,'worker']);await q("update public.analysis_jev_batch_tasks set status='unknown',lease_until=now()-interval '1 minute' where id=$1",[t.id]);await rpc('jev_shared_refresh',[auto.id]);
 // Explicit offline clock jump, not a production escape hatch.
 await db.exec('reset role;alter table public.analysis_jev_batch_runs disable trigger batch_frozen');
 await q("update public.analysis_jev_batch_runs set expires_at=clock_timestamp()-interval '1 minute' where id=$1",[auto.id]);
 await db.exec('alter table public.analysis_jev_batch_runs enable trigger batch_frozen;set local role service_role');
 await q('select private.cleanup_shared_jev()');
 expect(await q('select * from public.analysis_jev_batch_runs')).toEqual([]);expect(await q('select * from public.analysis_jev_batch_tasks')).toEqual([]);
 expect((await q('select state,result from private.shared_jev_analyses')).every(x=>x.state==='unknown'&&x.result===null)).toBe(true);
 const ledger=await q('select * from private.provider_attempt_ledger');expect(ledger).toHaveLength(1);expect(ledger[0].attempts).toBe(1);expect(ledger[0].outcome).toBe('unknown');
 expect(JSON.stringify(ledger)).not.toContain('Original');
});
it('the real publication triggers permit a pinned rotated corpus, mark it dated/stale and complete its source',async()=>{
 const s=await source();await allocate(s);await q("update private.shared_jev_analyses set state='ready',result='{}',result_sha256=public.jls_restaurant_hash('{}')");
 const {run}=await manualQueue(s);await q("update public.report_corpus_scopes set stale=true,stale_reason='CORPUS_CHANGED' where source_run_id=$1",[s.id]);
 await q("update public.analysis_parallel_reports set state='completed',generated_at=clock_timestamp(),controls='{\"technical_checks_passed\":true,\"evidence\":[]}',derived_report='{\"report\":{\"categories\":[],\"positive_aspects\":[],\"negative_aspects\":[],\"recommendations\":[]}}' where id=(select report_id from public.analysis_jev_batch_runs where id=$1)",[run]);
 expect(await q('select state from public.analysis_parallel_reports')).toEqual([{state:'completed'}]);
 expect(await q('select status from public.historical_report_runs where id=$1',[s.id])).toEqual([{status:'completed'}]);
 expect(await q('select stale from public.current_report_publications')).toEqual([{stale:true}]);
 expect((await q('select jsonb_array_length(source_bindings) n from public.current_report_publications'))[0].n).toBe(4);
});
it('preserves provably compatible legacy native results before disposable-source retirement',async()=>{
 const s=await source(4),{run}=await manualQueue(s),t=await rpc<BatchTask>('jev_batch_claim',[run,'worker']);
 const raw=JSON.stringify(mockBatchJevResponse(JSON.parse(t.request_wire))),receipt={request_sha256:t.request_sha256,http_status:200,error:null,raw_response_text:raw,raw_response_sha256:await analysisTextSha256(raw),served_model:'jev-1.13.0',usage:{input_tokens:101,output_tokens:202}};
 await rpc('jev_batch_receive',[t.id,'worker',receipt,await directHash(receipt)]);
 const received=await rpc<BatchTask>('jev_batch_claim',[run,'projector']),[br]=await q<BatchRun>('select * from public.analysis_jev_batch_runs where id=$1',[run]),projection=await validateBatchTask(br,received);
 await rpc('jev_batch_save_projection',[t.id,'projector',projection,await directHash(projection),null]);
 // Simulate an existing pre-feature projection: only the shared index is absent.
 await q('delete from private.shared_jev_analyses');
 for(const r of s.rows)await q("insert into public.reviews(id,organization_id,establishment_id,external_review_id,rating,requires_attention,historical_import,original_text,original_language,published_at) values($1,$2,$3,$4,$5,$6,true,$7,'vi',clock_timestamp())",[r.id,org,est,r.google_review_id,r.rating,r.rating<=3,r.original_text]);
 await q('select private.preserve_retiring_shared_jev($1)',[s.id]);
 expect((await q('select state,source_review_id from private.shared_jev_analyses')).every(x=>x.state==='ready'&&s.rows.some(r=>r.id===x.source_review_id))).toBe(true);
 const next=await source(4);expect(sharedMissingIds(await allocate(next))).toEqual([]);
 expect((await q('select count(*)::int n from public.analysis_jev_batch_tasks'))[0].n).toBe(1);
});
