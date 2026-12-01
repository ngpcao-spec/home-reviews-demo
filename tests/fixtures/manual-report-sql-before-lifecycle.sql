-- Local subset of the production schema at the manual lifecycle boundary.
-- The external wake is captured in an outbox. No HTTP can be sent.
create schema net;
create schema vault;
create table vault.decrypted_secrets(name text,decrypted_secret text);
create table public.test_report_outbox(body jsonb);
create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer)
returns bigint language plpgsql security definer as $$
begin
  if current_setting('test.fail_report_wake',true)='on' then raise exception 'TEST_WAKE_FAILURE'; end if;
  insert into public.test_report_outbox values(body); return 1;
end
$$;

create table private.shared_restaurant_runtime(singleton boolean primary key,enabled boolean not null);
insert into private.shared_restaurant_runtime values(true,false);
create table private.shared_restaurant_pilot_places(place_id text primary key);
create table private.shared_restaurant_establishments(establishment_id uuid primary key,restaurant_id uuid not null,organization_id uuid not null);
create table private.shared_restaurant_subscriptions(restaurant_id uuid,organization_id uuid,language text,primary key(restaurant_id,organization_id));
create table private.shared_restaurant_sol_waiters(source_run_id uuid not null,consumer_run_id uuid primary key);
create table public.analysis_jls_source_certificate_refs(source_table text,source_id uuid);
create table public.review_retention_events(created_at timestamptz);

CREATE OR REPLACE FUNCTION public.jev_batch_receive_sol(p_run uuid, p_worker text, p_body jsonb, p_sha text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.analysis_jev_batch_runs;begin
 if current_user<>'service_role' or public.jls_restaurant_hash(p_body)<>p_sha then raise exception 'FORBIDDEN';end if;
 select * into r from public.analysis_jev_batch_runs where id=p_run for update;
 if r.sol_receipt is not null then return r.sol_receipt_sha256=p_sha;end if;
 if r.sol_request_count<>1 or r.sol_worker is distinct from p_worker then return false;end if;
 update public.analysis_jev_batch_runs set sol_receipt=p_body,sol_receipt_sha256=p_sha,stage='validate_sol' where id=r.id;
 perform public.jev_batch_wake(r.id);return true;
end $function$;

CREATE OR REPLACE FUNCTION public.jev_batch_save_draft(p_run uuid, p_body jsonb, p_sha text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.analysis_jev_batch_runs;begin
 if current_user<>'service_role' or public.jls_restaurant_hash(p_body) is distinct from p_sha then raise exception 'FORBIDDEN';end if;
 select * into r from public.analysis_jev_batch_runs where id=p_run for update;
 if r.draft is not null then return r.draft_sha256=p_sha;end if;
 if r.template?'evidence_selector' then
  if not public.report_evidence_selector_matches(r.template#>>'{evidence_selector,version}',r.template->'evidence_selector')
   or p_body->'evidence_selector' is distinct from r.template->'evidence_selector'
   or p_body#>>'{selection,version}' is distinct from r.template#>>'{evidence_selector,version}'
   then raise exception 'BATCH_EVIDENCE_SELECTOR_CHANGED';end if;
 elsif p_body->'evidence_selector' is not null or p_body#>>'{selection,version}' is distinct from 'jls-direct4-negative-mixed-coverage-v1'
  then raise exception 'BATCH_EVIDENCE_SELECTOR_CHANGED';end if;
 if r.id is null or r.status<>'running' or not r.armed or r.stage<>'prepare_evidence' or r.envelope is not null
 or exists(select 1 from public.analysis_jev_batch_tasks where run_id=r.id and status<>'completed')
 or p_body#>>'{compact_manifest,source_snapshot_sha256}' is distinct from r.snapshot_sha256
 or (p_body->>'request_json')::jsonb->>'model' is distinct from 'gpt-6.1-sol'
 or public.jls_restaurant_hash((p_body->>'request_json')::jsonb) is distinct from p_body->>'request_sha256'
 then raise exception 'BATCH_DRAFT_NOT_READY';end if;
 update public.analysis_jev_batch_runs set draft=p_body,draft_sha256=p_sha,draft_created_at=clock_timestamp(),stage='measure_sol' where id=r.id;
 perform public.jev_batch_wake(r.id);return true;
end $function$;

CREATE OR REPLACE FUNCTION public.jev_batch_save_envelope(p_run uuid, p_body jsonb, p_sha text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.analysis_jev_batch_runs;begin
 if current_user<>'service_role' or public.jls_restaurant_hash(p_body) is distinct from p_sha then raise exception 'FORBIDDEN';end if;
 select * into r from public.analysis_jev_batch_runs where id=p_run for update;
 if r.envelope is not null then return r.envelope_sha256=p_sha;end if;
 if r.id is null or r.stage not in('prepare_evidence','measure_sol') or exists(select 1 from public.analysis_jev_batch_tasks where run_id=r.id and status<>'completed')
 or r.draft is not null and p_body-'measurement' is distinct from r.draft
 or (p_body->>'request_json')::jsonb->>'model'<>'gpt-6.1-sol' or p_body->'compact_manifest' is null
 or not coalesce(p_body#>>'{measurement,version}'='jls-sol-envelope-32k-v1'
  and (p_body#>>'{measurement,guarded_input_tokens}')::int between 1 and 32768
  and (p_body#>>'{measurement,request_bytes}')::int=octet_length(p_body->>'request_json')
  and (p_body#>>'{measurement,request_bytes}')::int<=1048576
  and (p_body#>>'{measurement,output_reserved_tokens}')::int=9500,false) then raise exception 'BATCH_SOL_NOT_READY';end if;
 update public.analysis_jev_batch_runs set envelope=p_body,envelope_sha256=p_sha,envelope_prepared_at=clock_timestamp(),stage='sol' where id=r.id;
 update public.analysis_parallel_reports set statistics=p_body->'statistics' where id=r.report_id;
 perform public.jev_batch_wake(r.id);return true;
end $function$;

CREATE OR REPLACE FUNCTION public.shared_restaurant_runtime_enabled()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select enabled from private.shared_restaurant_runtime where singleton;
$function$;

CREATE OR REPLACE FUNCTION private.shared_pilot_place(p_place text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$begin
 perform pg_advisory_xact_lock(75302145);
 return public.shared_restaurant_runtime_enabled() and exists(
  select 1 from private.shared_restaurant_pilot_places where place_id=p_place);
end $function$;

CREATE OR REPLACE FUNCTION private.shared_pilot_establishment(p_establishment uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select private.shared_pilot_place((select place_id from public.establishments where id=p_establishment));
$function$;

CREATE OR REPLACE FUNCTION public.shared_restaurant_for_establishment(p_establishment uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select l.restaurant_id from private.shared_restaurant_establishments l
  join public.establishments e on e.id=l.establishment_id and e.active
  join private.shared_restaurant_subscriptions s on s.restaurant_id=l.restaurant_id and s.organization_id=e.organization_id
  where e.id=p_establishment and private.shared_pilot_establishment(p_establishment);
$function$;

CREATE OR REPLACE FUNCTION public.pilot_evidence_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$begin if tg_op='DELETE' and current_user in('postgres','supabase_admin') and current_setting('home.retention_maintenance',true)='on' then return old;end if; raise exception 'EVIDENCE_AUDIT_IMMUTABLE';end $function$;

CREATE OR REPLACE FUNCTION public.wake_current_jev_preparation(p_source uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare result bigint;begin
 if current_user<>'service_role' then raise exception 'FORBIDDEN';end if;
 if not exists(select 1 from public.report_generation_requests q join public.historical_report_runs s on s.id=q.source_run_id
  where s.id=p_source and q.engine='jev_sol_v2' and q.jev_transport='batch_initial_v1' and q.comparison_id is null
  and s.status in('queued','running','retry') and s.locked_by is null and s.created_at+interval '24 hours'>now()
  and (s.lease_until is null or s.lease_until<=now()) and (s.next_retry_at is null or s.next_retry_at<=now())
  and ((s.status='queued' and s.started_at is null and s.attempt_count=0)
   or (s.snapshot->'reviews' is not null and s.snapshot->'base' is not null))) then return null;end if;
 select net.http_post(url:='https://ihuztjkblywzjdruusdj.supabase.co/functions/v1/process-historical-report-jobs',
  headers:=jsonb_build_object('Content-Type','application/json','x-home-reviews-scheduler',
   (select decrypted_secret from vault.decrypted_secrets where name='home_reviews_scheduler_token')),
  body:='{}'::jsonb,timeout_milliseconds:=180000) into result;return result;
end $function$;

CREATE OR REPLACE FUNCTION public.wake_new_current_batch_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if current_user<>'service_role' then raise exception 'FORBIDDEN';end if;
 begin
  perform public.wake_current_jev_preparation(new.source_run_id);
 exception when others then
  -- Retain the durable request for the cron if wake scheduling itself fails.
  -- Never log SQLERRM: it could contain privileged request details.
  raise warning 'CURRENT_BATCH_INITIAL_WAKE_FAILED_CRON_RECOVERY';
 end;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION public.claim_historical_report_jobs(p_worker_id uuid, p_limit integer DEFAULT 2)
 RETURNS SETOF historical_report_runs
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.historical_report_runs; capacity integer; claimed integer:=0;
begin
  perform pg_advisory_xact_lock(hashtextextended('historical-report-global-capacity',0));
  select greatest(0,2-count(*)::integer) into capacity from public.historical_report_runs
    where status in ('queued','running','retry') and lease_until>now();
  capacity:=least(capacity,greatest(0,least(p_limit,2)));
  for r in select * from public.historical_report_runs
    where not exists(select 1 from public.report_generation_requests req where req.source_run_id=historical_report_runs.id and req.engine='jev_sol_v2' and req.comparison_id is not null) and status in ('queued','running','retry') and (lease_until is null or lease_until<=now())
      and (next_retry_at is null or next_retry_at<=now()) order by updated_at,id for update skip locked
  loop
    exit when claimed>=capacity;
    if exists(select 1 from public.historical_report_runs where establishment_id=r.establishment_id and lease_until>now() and status in ('queued','running','retry')) then continue; end if;
    if r.attempt_count>=5 then
      update public.historical_report_runs set status='failed',error_code='REPORT_ATTEMPTS_EXHAUSTED',last_error='REPORT_ATTEMPTS_EXHAUSTED',
        locked_by=null,lease_until=null,updated_at=now() where id=r.id returning * into r;
      return next r;
      continue;
    end if;
    update public.historical_report_runs set status='running',locked_by=p_worker_id,lease_until=now()+interval '240 seconds',
      attempt_count=attempt_count+1,started_at=coalesce(started_at,now()),next_retry_at=null,
      lease_recovery_count=lease_recovery_count+case when r.locked_by is not null then 1 else 0 end,
      last_error=case when r.locked_by is not null then 'REPORT_LEASE_RECOVERED' else last_error end,
      token_usage_complete=case when r.locked_by is not null then false else token_usage_complete end,
      updated_at=now() where id=r.id returning * into r;
    claimed:=claimed+1;
    return next r;
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION public.jev_batch_finish(p_run uuid, p_status text, p_result jsonb, p_usage jsonb, p_error text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.analysis_jev_batch_runs;begin
 if current_user<>'service_role' or p_status not in('completed','needs_review','invalid_output','billing_uncertain') then raise exception 'FORBIDDEN';end if;
 select * into r from public.analysis_jev_batch_runs where id=p_run; if r.current_source_run_id is not null then perform pg_advisory_xact_lock(hashtextextended('recent-text-corpus:'||r.establishment_id::text,0));end if; select * into r from public.analysis_jev_batch_runs where id=p_run for update;
 if r.status<>'running' then return true;end if;
 if r.stage<>'validate_sol' or r.sol_receipt is null or r.sol_request_count<>1 then return false;end if;
 update public.analysis_parallel_reports set state=p_status,error_code=p_error,generated_at=now(),raw_response=p_result->'response',original_report=p_result->'original_report',derived_report=p_result->'derived_report',
  controls=p_result->'controls',corrections=p_result->'corrections',usage=p_usage||jsonb_build_object('wall_duration_ms',extract(epoch from(clock_timestamp()-r.created_at))*1000) where id=r.report_id and configuration_version='jev-multi-review-initial-v1' and current_source_run_id is not distinct from r.current_source_run_id;
 if not found then raise exception 'BATCH_PUBLICATION_BINDING_CHANGED';end if; select state,error_code into p_status,p_error from public.analysis_parallel_reports where id=r.report_id;
 if r.current_source_run_id is not null then
  update public.historical_report_runs set ai_calls=coalesce((p_usage#>>'{jev,new_provider_attempts}')::int,0)+1,
   input_tokens=coalesce((p_usage#>>'{jev,new_usage,input_tokens}')::bigint,0)+coalesce((p_usage#>>'{sol,usage,input_tokens}')::bigint,0),
   output_tokens=coalesce((p_usage#>>'{jev,new_usage,output_tokens}')::bigint,0)+coalesce((p_usage#>>'{sol,usage,output_tokens}')::bigint,0),
   token_usage_complete=coalesce((p_usage#>>'{jev,new_usage,usage_complete}')::boolean,false) and p_usage#>>'{sol,usage,input_tokens}' is not null,updated_at=now() where id=r.current_source_run_id;
 end if;
 update public.analysis_jev_batch_runs set status=p_status,error_code=p_error,completed_at=now(),armed=false where id=r.id;return true;
end $function$;

CREATE OR REPLACE FUNCTION public.guard_current_v2_snapshot()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$begin
 if old.snapshot?'reviews' and new.snapshot is distinct from old.snapshot and exists(select 1 from public.report_generation_requests where source_run_id=old.id and engine='jev_sol_v2') then raise exception 'CURRENT_V2_SNAPSHOT_IMMUTABLE';end if;return new;end $function$;

CREATE OR REPLACE FUNCTION public.guard_jls_certified_source()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare sid uuid;begin if tg_op='DELETE' and current_user in('postgres','supabase_admin') and current_setting('home.retention_maintenance',true)='on' then return old;end if;
 if tg_op='INSERT' then
  sid=new.run_id;
  perform pg_advisory_xact_lock_shared(hashtextextended('jls-frozen-source:'||sid::text,0));
  if exists(select 1 from public.analysis_jls_source_certificate_refs where source_table='analysis_jls_restaurant_runs' and source_id=sid)
  then raise exception 'JLS_CERTIFIED_SOURCE_IMMUTABLE';end if;
  return new;
 end if;
 if tg_table_name='historical_report_runs' and tg_op='UPDATE'
 and exists(select 1 from public.report_generation_requests q where q.source_run_id=old.id and q.engine='jev_sol_v2')
 and (to_jsonb(new)-array['status','locked_by','lease_until','updated_at','completed_at','error_code','last_error'])=(to_jsonb(old)-array['status','locked_by','lease_until','updated_at','completed_at','error_code','last_error']) then return new;end if; if exists(select 1 from public.analysis_jls_source_certificate_refs where source_table=tg_table_name and source_id=old.id)
 then raise exception 'JLS_CERTIFIED_SOURCE_IMMUTABLE';end if;
 if tg_op='DELETE' then return old;end if;return new;
end $function$;

CREATE OR REPLACE FUNCTION public.guard_parallel_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$begin if tg_op='DELETE' and current_user in('postgres','supabase_admin') and current_setting('home.retention_maintenance',true)='on' then return old;end if;
 if tg_op='DELETE' then raise exception 'IMMUTABLE_HISTORY';end if;
 if old.derived_report is not null or old.raw_response is not null or old.imported_derivative_id is not null then raise exception 'IMMUTABLE_HISTORY';end if;
 if (to_jsonb(new)-array['state','error_code','raw_response','original_report','derived_report','corrections','controls','statistics','usage','generated_at'])<>(to_jsonb(old)-array['state','error_code','raw_response','original_report','derived_report','corrections','controls','statistics','usage','generated_at']) then raise exception 'IMMUTABLE_SOURCE';end if;return new;
end $function$;

CREATE OR REPLACE FUNCTION public.maintain_recent_review_corpora()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e record;s record;n integer=0;begin
 if not exists(select 1 from public.review_corpus_policy where enabled and not paused) then return jsonb_build_object('paused',true);end if;
 for e in select id from public.establishments order by id loop perform private.apply_recent_review_retention(e.id);n=n+1;end loop;
 for s in select old.id source_id from public.historical_report_runs old join public.report_corpus_scopes sc on sc.source_run_id=old.id
  where old.status in('completed','failed') and exists(
   select 1 from public.analysis_parallel_reports newer join public.historical_report_runs src on src.id=newer.current_source_run_id
   where newer.establishment_id=old.establishment_id and newer.language=old.language and newer.state in('completed','needs_review')
   and (src.created_at,src.id)>(old.created_at,old.id))
 loop perform private.retention_retire_source(s.source_id,'SUPERSEDED_REPORT');end loop;
 delete from public.review_retention_events where created_at<now()-interval '90 days';
 return jsonb_build_object('establishments_checked',n);
end $function$;

CREATE OR REPLACE FUNCTION private.record_retention_attempt(p_relation text, j jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare n integer;ph text;rec jsonb;u jsonb;key text;src jsonb;outcome text;scope text;begin
 n=coalesce(private.retention_number(j,'request_count'),private.retention_number(j,'ai_attempt_count'),private.retention_number(j,'provider_requests'),0)::integer;
 ph=coalesce(j->>'phase',case when p_relation='public.reviews' then 'review_ai' when p_relation like '%sync%' or p_relation like '%import%' then 'ingestion' else 'native' end);
 scope=case when p_relation like '%sync%' or p_relation like '%import%' then 'ingestion_summary_not_additive' else 'native_attempt' end;
 if private.retention_number(j,'sol_request_count')>0 then n=(j->>'sol_request_count')::int;ph='sol';end if;
 if p_relation='public.historical_report_runs' then
  if j#>>'{snapshot,analysis_version}' in('9','10','11') or exists(select 1 from public.report_generation_requests q where q.source_run_id=(j->>'id')::uuid and q.engine='jev_sol_v2') then return;end if;
  n=coalesce(private.retention_number(j,'ai_calls'),0)::int;ph='legacy_sol_summary';scope='legacy_summary_not_additive';
 end if;
 if n<=0 then return;end if;
 if p_relation='public.analysis_jev_batch_tasks' then
  j=j||jsonb_build_object('establishment_id',(select establishment_id from public.analysis_jev_batch_runs where id=(j->>'run_id')::uuid),'model','jev-1.13.0');
 end if;
 key=coalesce(j->>'id',j->>'task_id',j->>'run_id',encode(extensions.digest((j-'text'-'original_text'-'payload'-'request'-'result'-'body')::text,'sha256'),'hex'));
 rec=coalesce(nullif(j->'sol_receipt','null'),nullif(j->'receipt','null'),nullif(j->'response','null'));
 if rec is null and p_relation='public.analysis_jls_restaurant_tasks' then
  begin select wire::jsonb||jsonb_build_object('receipt_sha256',outcome_sha256) into rec from public.analysis_jls_task_receipts where task_id=(j->>'id')::uuid limit 1;exception when others then rec=null;end;
 end if;
 u=coalesce(rec->'usage',j->'usage');
 if rec->>'raw_response_text' like '{%' then begin src=(rec->>'raw_response_text')::jsonb;u=coalesce(src->'usage',u);exception when others then null;end;end if;
 outcome=case when j->>'status' in('unknown','billing_uncertain') then 'unknown' when j->>'status' in('completed','reused','success') then 'completed' when rec is not null then 'received' when j->>'status' in('failed','invalid_output') then 'failed' else 'unknown' end;
 insert into private.provider_attempt_ledger(source_relation,source_key,phase,organization_id,establishment_id,provider,model,attempts,outcome,request_sha256,receipt_sha256,provider_request_id,input_tokens,output_tokens,cache_read_tokens,cache_write_tokens,duration_ms,usage_complete,started_at,completed_at,accounting_scope)
 values(p_relation,key,ph,nullif(j->>'organization_id','')::uuid,nullif(j->>'establishment_id','')::uuid,
  coalesce(j->>'provider',case when ph='sol' or ph like '%sol%' then 'openai' when ph in('jev','native') then 'jev' end),
  coalesce(j->>'served_model',j->>'model',j->>'ai_model',rec->>'served_model',src->>'model'),n,outcome,
  coalesce(j->>'request_sha256',j->>'request_raw_sha256',rec->>'request_sha256'),coalesce(j->>'receipt_sha256',rec->>'receipt_sha256'),coalesce(j->>'provider_request_id',rec->>'provider_request_id'),
  coalesce(private.retention_number(j,'input_tokens'),private.retention_number(j,'ai_input_tokens'),private.retention_number(u,'input_tokens')),
  coalesce(private.retention_number(j,'output_tokens'),private.retention_number(j,'ai_output_tokens'),private.retention_number(u,'output_tokens')),
  coalesce(private.retention_number(u,'cache_read_input_tokens'),private.retention_number(u->'input_tokens_details','cached_tokens')),
  coalesce(private.retention_number(u,'cache_creation_input_tokens'),private.retention_number(u->'input_tokens_details','cache_write_tokens')),coalesce(private.retention_number(j,'duration_ms'),private.retention_number(rec,'duration_ms')),
  coalesce(private.retention_number(j,'input_tokens'),private.retention_number(j,'ai_input_tokens'),private.retention_number(u,'input_tokens')) is not null,
  nullif(coalesce(j->>'reserved_at',j->>'dispatched_at',j->>'started_at'),'')::timestamptz,nullif(j->>'completed_at','')::timestamptz,scope)
 on conflict(source_relation,source_key,phase) do update set
  outcome=case when excluded.outcome='unknown' and provider_attempt_ledger.outcome<>'unknown' then provider_attempt_ledger.outcome else excluded.outcome end,
  receipt_sha256=coalesce(provider_attempt_ledger.receipt_sha256,excluded.receipt_sha256),provider_request_id=coalesce(provider_attempt_ledger.provider_request_id,excluded.provider_request_id),
  input_tokens=coalesce(provider_attempt_ledger.input_tokens,excluded.input_tokens),output_tokens=coalesce(provider_attempt_ledger.output_tokens,excluded.output_tokens),
  cache_read_tokens=coalesce(provider_attempt_ledger.cache_read_tokens,excluded.cache_read_tokens),cache_write_tokens=coalesce(provider_attempt_ledger.cache_write_tokens,excluded.cache_write_tokens),
  duration_ms=coalesce(provider_attempt_ledger.duration_ms,excluded.duration_ms),usage_complete=provider_attempt_ledger.usage_complete or excluded.usage_complete,
  completed_at=coalesce(provider_attempt_ledger.completed_at,excluded.completed_at);
end $function$;

CREATE OR REPLACE FUNCTION private.retention_retire_source(p_source uuid, p_reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.historical_report_runs;b public.analysis_jev_batch_runs;sc public.report_corpus_scopes;r public.analysis_parallel_reports;t text;prior text;begin

 select * into s from public.historical_report_runs where id=p_source;
 if s.id is null then return true;end if; perform pg_advisory_xact_lock(hashtextextended('recent-text-corpus:'||s.establishment_id::text,0)); select * into s from public.historical_report_runs where id=p_source for update; if s.id is null then return true;end if;
 if p_reason in('CORPUS_REVIEW_REMOVED','CORPUS_CHANGED','REVIEW_METADATA_CHANGED') and private.report_frozen_allowed(p_source) and s.status in('queued','running','retry') then return false;end if;
 if exists(select 1 from public.report_generation_requests where source_run_id=p_source and shared_jev_version is not null)
 and exists(select 1 from public.analysis_jev_batch_tasks bt join public.analysis_jev_batch_runs br on br.id=bt.run_id where br.current_source_run_id=p_source and bt.request_count=1 and bt.receipt is null and bt.lease_until>clock_timestamp()) then return false;end if; select * into b from public.analysis_jev_batch_runs where current_source_run_id=p_source;
 if b.id is not null and (exists(select 1 from public.analysis_jev_batch_tasks where run_id=b.id and status='reserved' and lease_until>now()) or b.sol_request_count=1 and b.sol_receipt is null and b.sol_lease_until>now()) then
  update public.analysis_jev_batch_runs set armed=false where id=b.id;
  update public.report_corpus_scopes set stale=true,stale_reason=p_reason where source_run_id=p_source;
  return false;
 end if;
 select * into sc from public.report_corpus_scopes where source_run_id=p_source;
 select * into r from public.analysis_parallel_reports where current_source_run_id=p_source;
 if sc.source_run_id is not null then insert into private.retired_report_scopes(establishment_id,language,organization_id,report_id,source_run_id,generated_at,review_count,period_start,period_end,reason)
  values(s.establishment_id,s.language,s.organization_id,r.id,s.id,r.generated_at,sc.review_count,sc.period_start,sc.period_end,p_reason)
  on conflict(establishment_id,language) do update set report_id=excluded.report_id,source_run_id=excluded.source_run_id,generated_at=excluded.generated_at,review_count=excluded.review_count,period_start=excluded.period_start,period_end=excluded.period_end,retired_at=now(),reason=excluded.reason;end if;
 perform private.record_retention_attempt('public.analysis_jev_batch_runs',to_jsonb(b));
 perform private.record_retention_attempt('public.analysis_jev_batch_tasks',to_jsonb(x)) from public.analysis_jev_batch_tasks x where run_id=b.id;
 insert into private.retired_generation_keys select id,source_run_id,now(),(select epoch from public.review_corpus_policy) from public.report_generation_requests where source_run_id=p_source on conflict do nothing;
 prior=current_setting('home.retention_maintenance',true);perform set_config('home.retention_maintenance','on',true);
 -- Explicit reviewed current-pipeline tables only. FK constraints remain on.

 perform private.preserve_retiring_shared_jev(p_source);delete from private.shared_jev_consumers where consumer_id=p_source; delete from public.report_corpus_scopes where source_run_id=p_source;
 delete from public.report_generation_abandonments where source_run_id=p_source;
 delete from public.report_generation_requests where source_run_id=p_source;
 delete from public.analysis_jev_batch_tasks where run_id=b.id;
 delete from public.analysis_jev_batch_runs where id=b.id;
 delete from public.analysis_parallel_reports where current_source_run_id=p_source;
 delete from public.analysis_parallel_launch_preparations where current_source_run_id=p_source;
 delete from public.historical_report_runs where id=p_source;

 perform set_config('home.retention_maintenance',coalesce(prior,''),true);return true;
end $function$;

CREATE OR REPLACE FUNCTION private.store_current_report_publication(p jsonb, sc jsonb, p_created_at timestamp with time zone, p_recovery boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare doc jsonb;bindings jsonb;ev jsonb;meta jsonb;is_stale boolean;s record;changed integer;
begin
 if p->>'state' is distinct from 'completed' or p#>>'{controls,technical_checks_passed}' is distinct from 'true'
 or p#>'{derived_report,report}' is null or p->>'generated_at' is null or sc->>'source_run_id' is distinct from p->>'current_source_run_id'
 or sc->>'establishment_id' is distinct from p->>'establishment_id' or sc->>'organization_id' is distinct from p->>'organization_id'
 or p_created_at is null then raise exception 'PUBLICATION_SOURCE_INVALID';end if;
 perform pg_advisory_xact_lock(hashtextextended('recent-text-corpus:'||(p->>'establishment_id'),0));
 is_stale=coalesce((sc->>'stale')::boolean,false) or sc->>'fingerprint' is distinct from public.review_corpus_fingerprint((p->>'establishment_id')::uuid);
 is_stale=is_stale or not exists(select 1 from public.review_corpus_policy where enabled and not paused and epoch::text=sc->>'policy_epoch'); if not p_recovery and not exists(select 1 from public.historical_report_runs where id=(p->>'current_source_run_id')::uuid and establishment_id=(p->>'establishment_id')::uuid and organization_id=(p->>'organization_id')::uuid and language=p->>'language') then raise exception 'PUBLICATION_TENANT_OR_LANGUAGE_CHANGED';end if;
 if exists(select 1 from public.report_generation_abandonments where source_run_id=(p->>'current_source_run_id')::uuid)
 or exists(select 1 from public.historical_report_runs where id=(p->>'current_source_run_id')::uuid and status='failed')
 then return false; end if;
if is_stale and not p_recovery and not private.report_frozen_allowed((p->>'current_source_run_id')::uuid) then return false;end if;
 select coalesce(jsonb_agg(x),'[]') into bindings from (
  select jsonb_build_object('id',r->>'id','google_review_id_sha256',case when nullif(btrim(coalesce(r->>'google_review_id',r->>'external_review_id')),'') is not null then encode(extensions.digest(btrim(coalesce(r->>'google_review_id',r->>'external_review_id')),'sha256'),'hex') end,'rating',r->'rating','published_at',r->'published_at','analysis_language',r->'analysis_language',
   'original_language',coalesce(r->'original_language',r#>'{translation_provenance,original_language}'),'analysis_source',r->'analysis_source','translation_provenance',r->'translation_provenance','review_detailed_rating',r->'review_detailed_rating','review_context',private.recommendation_spend_context_v1(r->'review_context'),
   'analysis_text_sha256',coalesce(r->>'analysis_text_sha256',encode(extensions.digest(coalesce(r->>'analysis_text',''),'sha256'),'hex')),
   'original_text_sha256',coalesce(r->>'original_text_sha256',encode(extensions.digest(coalesce(r->>'original_text',''),'sha256'),'hex'))) x
  from jsonb_array_elements(p->'source_reviews') r) t;
 if jsonb_array_length(bindings)<>(sc->>'review_count')::int then raise exception 'PUBLICATION_BINDINGS_INCOMPLETE';end if;
 select coalesce(jsonb_agg(jsonb_build_object('evidence_id',e->>'evidence_id','review_id',e->>'review_id','category',e->>'category','polarity',e->>'polarity','quote_sha256',e->>'quote_sha256')),'[]') into ev from jsonb_array_elements(p#>'{controls,evidence}') e;
 select coalesce(jsonb_object_agg(k,v),'{}') into meta from jsonb_each(case when jsonb_typeof(p->'source_report')='object' then p->'source_report' else '{}'::jsonb end) x(k,v)
 where k in('generation_id','ai_status','stored_reviews_count','preferred_language','sample_average_rating','food_average','food_review_count','service_average','service_review_count','atmosphere_average','atmosphere_review_count','customer_rating_statistics','analysis_input_stats');
 doc=jsonb_build_object('id',p->'id','current_source_run_id',p->'current_source_run_id','reference_generation_id',p->'reference_generation_id','state','completed','error_code',null,
  'created_at',p->'created_at','generated_at',p->'generated_at','configuration_version',p->'configuration_version','derived_report',private.publication_generated_report(p->'derived_report'),
  'original_report',null,'raw_response',null,'corrections',null,'source_report',meta,'source_reviews','[]'::jsonb,'statistics',p->'statistics','usage',p->'usage',
  'controls',jsonb_build_object('technical_checks_passed',true,'section_issues','[]'::jsonb,'semantic_correctness_guaranteed',false,'dated_publication',true));
 insert into public.current_report_publications(establishment_id,organization_id,language,report_id,source_run_id,source_created_at,generated_at,scope,document,source_bindings,evidence_bindings,stale,stale_reason,provenance)
 values((p->>'establishment_id')::uuid,(p->>'organization_id')::uuid,p->>'language',(p->>'id')::uuid,(p->>'current_source_run_id')::uuid,p_created_at,(p->>'generated_at')::timestamptz,sc,doc,bindings,ev,is_stale,case when is_stale then 'CORPUS_CHANGED' end,
  jsonb_build_object('method',case when p_recovery then 'saved_response_dated_recovery' else 'validated_current_publication' end,'provider_calls',0))
 on conflict(establishment_id,language) do update set report_id=excluded.report_id,source_run_id=excluded.source_run_id,source_created_at=excluded.source_created_at,
  generated_at=excluded.generated_at,scope=excluded.scope,document=excluded.document,source_bindings=excluded.source_bindings,evidence_bindings=excluded.evidence_bindings,
  stale=excluded.stale,stale_reason=excluded.stale_reason,provenance=excluded.provenance,updated_at=now()
 where current_report_publications.report_id<>excluded.report_id and (excluded.source_created_at,excluded.source_run_id)>(current_report_publications.source_created_at,current_report_publications.source_run_id);
 get diagnostics changed=row_count;
 if changed>0 then
  for s in select old.current_source_run_id from public.analysis_parallel_reports old join public.historical_report_runs src on src.id=old.current_source_run_id
   where old.establishment_id=(p->>'establishment_id')::uuid and old.language=p->>'language' and old.state='completed'
   and (src.created_at,src.id)<(p_created_at,(p->>'current_source_run_id')::uuid)
   loop perform private.retention_retire_source(s.current_source_run_id,'SUPERSEDED_REPORT');end loop;
 end if;
 return changed>0;
end $function$;

CREATE OR REPLACE FUNCTION private.capture_current_report_publication()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare sc public.report_corpus_scopes;created timestamptz;begin
 if new.current_source_run_id is not null and new.state='completed' and new.controls->>'technical_checks_passed'='true' then
  select * into sc from public.report_corpus_scopes where source_run_id=new.current_source_run_id;
  select created_at into created from public.historical_report_runs where id=new.current_source_run_id;
  perform private.store_current_report_publication(to_jsonb(new),to_jsonb(sc),created);
 end if;return new;
end $function$;

CREATE OR REPLACE FUNCTION private.pin_shared_jev_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if tg_when='BEFORE' then
  new.shared_jev_version=case when new.engine='jev_sol_v2' and new.jev_transport='batch_initial_v1' and exists(select 1 from private.shared_jev_runtime where enabled)
    and not exists (
      select 1 from public.report_generation_abandonments a where a.source_run_id=(
        select s.id from public.historical_report_runs s
        where s.establishment_id=new.establishment_id and s.organization_id=new.organization_id
          and s.language=new.language and s.id<>new.source_run_id
        order by s.created_at desc,s.id desc limit 1
      )
    ) then 'shared-jev-initial-v1' end;
 else
  if new.shared_jev_version is not null then update public.report_corpus_scopes set frozen_until=s.created_at+interval '24 hours'
   from public.historical_report_runs s where s.id=new.source_run_id and source_run_id=s.id;end if;
 end if;return new;
end $function$;

create trigger current_batch_request_wake after insert on public.report_generation_requests
for each row execute function public.wake_new_current_batch_request();
create trigger current_v2_snapshot_immutable before update on public.historical_report_runs
for each row execute function public.guard_current_v2_snapshot();
create trigger certified_source_guard before update or delete on public.historical_report_runs
for each row execute function public.guard_jls_certified_source();
create trigger immutable_parallel_launch_preparation before delete or update on public.analysis_parallel_launch_preparations
for each row execute function public.pilot_evidence_immutable();

grant usage on schema net,vault to service_role;
grant select on vault.decrypted_secrets to service_role;
grant select on public.test_report_outbox to service_role;
