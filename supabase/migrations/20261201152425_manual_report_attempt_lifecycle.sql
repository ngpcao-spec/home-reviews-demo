set local lock_timeout = '5s';

-- Lifecycle metadata survives removal of the transport and its input/output.
create table private.manual_report_attempts (
  source_run_id uuid primary key references public.historical_report_runs(id) on delete cascade,
  restaurant_key text not null,
  deadline_at timestamptz not null,
  restart_of uuid,
  terminal_at timestamptz,
  published_at timestamptz,
  cleanup_due_at timestamptz,
  cleanup_dispatched_at timestamptz,
  cleaned_at timestamptz
);
alter table private.manual_report_attempts enable row level security;
revoke all on private.manual_report_attempts from public, anon, authenticated, service_role;
grant select, insert on private.manual_report_attempts to service_role;
create unique index manual_report_one_active on private.manual_report_attempts(restaurant_key) where terminal_at is null;
create index manual_report_deadlines on private.manual_report_attempts(deadline_at) where terminal_at is null;
create index manual_report_cleanup_due on private.manual_report_attempts(cleanup_due_at) where cleaned_at is null and terminal_at is not null;

create function private.manual_report_restaurant_key(p_establishment uuid) returns text
language sql stable set search_path = '' as $$
  select coalesce('shared:' || public.shared_restaurant_for_establishment(p_establishment)::text,
    'establishment:' || p_establishment::text);
$$;

-- Existing unfinished current reports use their original launch time. Previously
-- published reports and all Google reviews remain outside this backfill.
insert into private.manual_report_attempts(source_run_id,restaurant_key,deadline_at)
select h.id, private.manual_report_restaurant_key(h.establishment_id), h.created_at + interval '20 minutes'
from public.historical_report_runs h join public.report_generation_requests q on q.source_run_id = h.id
where h.status in ('queued','running','retry') and q.engine = 'jev_sol_v2' and q.jev_transport = 'batch_initial_v1';

update private.automatic_report_runtime set enabled = false where singleton;

create or replace function public.enqueue_current_report(
  p_establishment uuid, p_organization uuid, p_user uuid, p_language text,
  p_request uuid, p_legacy_model text, p_legacy_version integer
) returns public.historical_report_runs
language plpgsql set search_path = '' set jit = 'off' as $$
declare
  old_request public.report_generation_requests;
  run public.historical_report_runs;
  restart uuid;
  owner_key text;
  as_of timestamptz;
begin
  if current_user <> 'service_role' or p_request is null or p_language is null or p_language not in ('fr','vi')
    or not exists(select 1 from public.establishments where id=p_establishment and organization_id=p_organization and active)
    or not exists(select 1 from public.organization_members where organization_id=p_organization and user_id=p_user and role in ('owner','admin','manager'))
  then raise exception 'FORBIDDEN'; end if;
  if nullif(current_setting('home.auto_report_reference',true),'') is not null then raise exception 'REPORT_MANUAL_ONLY'; end if;

  perform pg_advisory_xact_lock(hashtextextended('recent-text-corpus:' || p_establishment::text, 0));
  owner_key := private.manual_report_restaurant_key(p_establishment);
  perform pg_advisory_xact_lock(hashtextextended('manual-report:' || owner_key, 0));

  if exists(select 1 from private.retired_generation_keys where request_id=p_request) then raise exception 'REPORT_REQUEST_RETIRED'; end if;
  select * into old_request from public.report_generation_requests where id=p_request;
  if found then
    if (old_request.organization_id,old_request.establishment_id,old_request.authority_user_id,old_request.language)
      is distinct from (p_organization,p_establishment,p_user,p_language) then raise exception 'FORBIDDEN'; end if;
    select * into strict run from public.historical_report_runs where id=old_request.source_run_id;
    return run;
  end if;
  if exists(select 1 from public.review_corpus_policy where paused)
    or exists(select 1 from private.retention_rebuild_requests)
      and not exists(select 1 from private.retention_rebuild_requests where request_id=p_request)
  then raise exception 'RETENTION_TRANSITION_ACTIVE'; end if;

  select h.* into run from public.historical_report_runs h
    join public.report_generation_requests q on q.source_run_id=h.id
    where h.establishment_id=p_establishment and h.organization_id=p_organization and h.language=p_language
      and q.engine='jev_sol_v2' and q.jev_transport='batch_initial_v1'
      and h.status in ('queued','running','retry') order by h.created_at desc,h.id desc limit 1;
  if found then return run; end if;
  if exists(select 1 from private.manual_report_attempts where restaurant_key=owner_key and terminal_at is null)
    or exists(select 1 from public.historical_report_runs where establishment_id=p_establishment and status in ('queued','running','retry'))
    or exists(select 1 from public.analysis_parallel_reports p join public.analysis_jls_restaurant_runs legacy on legacy.id=p.run_id
      where p.establishment_id=p_establishment and legacy.status in ('queued','running'))
  then raise exception 'REPORT_ALREADY_IN_PROGRESS'; end if;
  if not exists(select 1 from public.report_pipeline_settings where id and engine='jev_sol_v2' and jev_transport='batch_initial_v1')
  then raise exception 'REPORT_PIPELINE_UNAVAILABLE'; end if;

  select h.* into run from public.historical_report_runs h join public.report_generation_requests q on q.source_run_id=h.id
  where h.establishment_id=p_establishment and h.organization_id=p_organization and h.language=p_language
    and q.engine='jev_sol_v2' and q.jev_transport='batch_initial_v1'
  order by h.created_at desc,h.id desc limit 1;
  if run.status='failed' then restart := run.id; end if;
  as_of := clock_timestamp();
  insert into public.historical_report_runs(organization_id,establishment_id,language,requested_by,status,snapshot,model,created_at)
  values(p_organization,p_establishment,p_language,p_user,'queued',
    public.freeze_recent_review_source(p_establishment,p_organization,p_language,as_of),'gpt-6.1-sol',as_of)
  returning * into run;
  insert into private.manual_report_attempts(source_run_id,restaurant_key,deadline_at,restart_of)
  values(run.id,owner_key,as_of + interval '20 minutes',restart);
  insert into public.report_generation_requests(id,organization_id,establishment_id,authority_user_id,language,engine,source_run_id,jev_transport)
  values(p_request,p_organization,p_establishment,p_user,p_language,'jev_sol_v2',run.id,'batch_initial_v1');
  return run;
end
$$;

-- Keep the immutable supplier fence within an attempt. An explicit new attempt
-- can use fresh authorizations, even if the preceding attempt had unknown costs.
create function private.manual_report_accepts_previous_charge(p_source uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from private.manual_report_attempts where source_run_id=p_source and restart_of is not null);
$$;

create function private.wake_manual_report_cleanup(p_source uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(url:='https://ihuztjkblywzjdruusdj.supabase.co/functions/v1/process-historical-report-jobs',
    headers:=jsonb_build_object('Content-Type','application/json','x-home-reviews-scheduler',
      (select decrypted_secret from vault.decrypted_secrets where name='home_reviews_scheduler_token')),
    body:=jsonb_build_object('mode','manual_report_cleanup','source_run_id',p_source),timeout_milliseconds:=15000);
end
$$;

create function private.record_manual_report_terminal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status not in ('completed','failed') or new.status is not distinct from old.status then return new; end if;
  update private.manual_report_attempts
  set terminal_at=clock_timestamp(),cleanup_due_at=clock_timestamp(),
    published_at=(select p.generated_at from public.current_report_publications p where p.source_run_id=new.id)
  where source_run_id=new.id and terminal_at is null;
  if not found then return new; end if;
  begin
    perform private.wake_manual_report_cleanup(new.id);
  exception when others then
    -- The cleanup is already due. Delivery failure cannot undo this terminal state.
    raise warning 'MANUAL_REPORT_CLEANUP_WAKE_FAILED';
  end;
  return new;
end
$$;
create trigger manual_report_terminal after update of status on public.historical_report_runs
for each row execute function private.record_manual_report_terminal();

create function public.fail_manual_report_attempt(p_source uuid,p_error text) returns boolean
language plpgsql security definer set search_path = '' set lock_timeout = '2s' as $$
declare
  run public.historical_report_runs;
  batch public.analysis_jev_batch_runs;
begin
  if coalesce(p_error,'') !~ '^[A-Z][A-Z_0-9]{0,95}$' then raise exception 'REPORT_FAILURE_CODE_INVALID'; end if;
  select h.* into run from public.historical_report_runs h join private.manual_report_attempts a on a.source_run_id=h.id
  where h.id=p_source and a.terminal_at is null and h.status in ('queued','running','retry');
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('recent-text-corpus:' || run.establishment_id::text,0));
  select * into batch from public.analysis_jev_batch_runs where current_source_run_id=p_source for update;
  if exists(select 1 from public.current_report_publications where source_run_id=p_source)
    or not exists(select 1 from public.historical_report_runs where id=p_source and status in ('queued','running','retry'))
  then return false; end if;

  update public.analysis_jev_batch_runs set status='blocked',armed=false,error_code=p_error,completed_at=clock_timestamp()
  where id=batch.id and status='running';
  update public.analysis_parallel_reports set state='blocked',error_code=p_error
  where id=batch.report_id and state='generating';
  update public.historical_report_runs set status='failed',error_code=p_error,last_error=p_error,
    locked_by=null,lease_until=null,completed_at=coalesce(completed_at,clock_timestamp()),updated_at=clock_timestamp()
  where id=p_source and status in ('queued','running','retry');
  return true;
end
$$;

create function private.expire_manual_report_attempts() returns void
language plpgsql set search_path = '' as $$
declare attempt record;
begin
  for attempt in select a.source_run_id,h.establishment_id from private.manual_report_attempts a
    join public.historical_report_runs h on h.id=a.source_run_id
    where a.terminal_at is null and a.deadline_at<=clock_timestamp()
    order by a.deadline_at,a.source_run_id limit 20
  loop
    -- Recheck on the next tick if receipt/publication currently owns this lock.
    if pg_try_advisory_xact_lock(hashtextextended('recent-text-corpus:' || attempt.establishment_id::text,0)) then
      begin
        perform public.fail_manual_report_attempt(attempt.source_run_id,'REPORT_ATTEMPT_TIMED_OUT');
      exception when lock_not_available then
        null;
      end;
    end if;
  end loop;
end
$$;

create function public.cleanup_manual_report_attempt(p_source uuid) returns text
language plpgsql security definer set search_path = '' set statement_timeout = '8s' set lock_timeout = '2s' as $$
declare
  attempt private.manual_report_attempts;
  run public.historical_report_runs;
  batch public.analysis_jev_batch_runs;
  previous_maintenance text;
  previous_cleanup text;
  pending_until timestamptz;
begin
  select * into attempt from private.manual_report_attempts where source_run_id=p_source for update skip locked;
  if not found or attempt.terminal_at is null then return 'not_ready'; end if;
  if attempt.cleaned_at is not null then return 'already_cleaned'; end if;
  if attempt.cleanup_due_at>clock_timestamp() then return 'deferred'; end if;
  select * into strict run from public.historical_report_runs where id=p_source;
  if run.status not in ('completed','failed') or run.status='completed' and attempt.published_at is null then return 'not_ready'; end if;

  perform pg_advisory_xact_lock(hashtextextended('shared-jev:' || run.establishment_id::text,0));
  select * into batch from public.analysis_jev_batch_runs where current_source_run_id=p_source for update;
  if batch.armed or batch.status='running' then
    if run.status<>'failed' then return 'not_ready'; end if;
    -- A preparation acknowledgement can be lost just after the batch exists.
    update public.analysis_jev_batch_runs set status='blocked',armed=false,error_code=run.error_code,
      completed_at=coalesce(batch.completed_at,clock_timestamp()) where id=batch.id returning * into batch;
  end if;
  select greatest(max(t.lease_until),case when batch.sol_request_count=1 and batch.sol_receipt is null then batch.sol_lease_until end)
    into pending_until from public.analysis_jev_batch_tasks t where t.run_id=batch.id and t.request_count=1 and t.receipt is null;
  if pending_until>clock_timestamp() then
    update private.manual_report_attempts set cleanup_due_at=pending_until where source_run_id=p_source;
    return 'awaiting_receipt';
  end if;
  if exists(select 1 from public.analysis_jls_source_certificate_refs
      where source_table='historical_report_runs' and source_id=p_source)
    or exists(select 1 from private.shared_jev_consumers c join private.shared_jev_analyses a using(identity_sha256)
      join public.analysis_jev_batch_tasks t on t.id=a.task_id
      where t.run_id=batch.id and c.consumer_id<>p_source and c.expires_at>clock_timestamp())
    or exists(select 1 from private.shared_restaurant_sol_waiters w join public.analysis_jev_batch_runs other on other.id=w.consumer_run_id
      where w.source_run_id=batch.id and other.armed and other.status='running' and other.expires_at>clock_timestamp())
  then
    update private.manual_report_attempts set cleanup_due_at=clock_timestamp()+interval '30 minutes' where source_run_id=p_source;
    return 'shared_dependency';
  end if;

  if batch.id is not null then
    perform private.record_retention_attempt('public.analysis_jev_batch_tasks',to_jsonb(t))
      from public.analysis_jev_batch_tasks t where t.run_id=batch.id and t.request_count>0;
    if batch.sol_receipt->>'shared_reused' is distinct from 'true' then
      perform private.record_retention_attempt('public.analysis_jev_batch_runs',to_jsonb(batch));
    end if;
  end if;
  previous_maintenance:=current_setting('home.retention_maintenance',true);
  previous_cleanup:=current_setting('home.manual_report_cleanup',true);
  perform set_config('home.retention_maintenance','on',true);
  perform set_config('home.manual_report_cleanup',p_source::text,true);

  delete from private.shared_jev_consumers where consumer_id=p_source;
  delete from private.shared_restaurant_sol_waiters where consumer_run_id=batch.id;
  -- Hold on to compatible ready results and unknown billing fences. Pending
  -- ownership from the closed attempt cannot leave a future consumer waiting.
  update private.shared_jev_analyses a set state=case when t.request_count=1 and t.receipt is null then 'unknown' else 'failed' end,
    updated_at=clock_timestamp()
  from public.analysis_jev_batch_tasks t where t.run_id=batch.id and a.task_id=t.id and a.state='pending';
  delete from public.analysis_jev_batch_tasks where run_id=batch.id;
  delete from public.analysis_jev_batch_runs where id=batch.id;
  delete from public.analysis_parallel_launch_preparations where current_source_run_id=p_source;
  if run.status='failed' then
    update public.report_generation_requests set comparison_id=null where source_run_id=p_source and comparison_id is not null;
    delete from public.analysis_parallel_reports where current_source_run_id=p_source;
  else
    -- Keep the archived report, its full set of review/evidence bindings and
    -- its usage. Only the duplicate raw Sol working output is removed.
    update public.analysis_parallel_reports set raw_response=null
    where current_source_run_id=p_source and state='completed' and raw_response is not null;
  end if;
  delete from public.report_corpus_scopes where source_run_id=p_source;
  update public.historical_report_runs set snapshot=jsonb_strip_nulls(jsonb_build_object(
    'analysis_version',snapshot->'analysis_version','retention',snapshot->'retention')),
    findings='[]',classifications='[]'
  where id=p_source;
  perform set_config('home.manual_report_cleanup',coalesce(previous_cleanup,''),true);
  perform set_config('home.retention_maintenance',coalesce(previous_maintenance,''),true);
  update private.manual_report_attempts set cleaned_at=clock_timestamp(),cleanup_due_at=null where source_run_id=p_source;
  return 'cleaned';
end
$$;

create function public.wake_due_manual_report_cleanup() returns integer
language plpgsql security definer set search_path = '' as $$
declare attempt record; dispatched integer := 0;
begin
  for attempt in select source_run_id from private.manual_report_attempts
    where terminal_at is not null and cleaned_at is null and cleanup_due_at<=clock_timestamp()
    order by coalesce(cleanup_dispatched_at,cleanup_due_at),source_run_id limit 8 for update skip locked
  loop
    begin
      perform private.wake_manual_report_cleanup(attempt.source_run_id);
      update private.manual_report_attempts set cleanup_dispatched_at=clock_timestamp()
      where source_run_id=attempt.source_run_id;
      dispatched:=dispatched+1;
    exception when others then
      raise warning 'MANUAL_REPORT_CLEANUP_WAKE_FAILED';
    end;
  end loop;
  return dispatched;
end
$$;

-- Recovery throws no publication/cleanup work into the same transaction.
create or replace function public.jev_batch_recover() returns integer
language plpgsql set search_path = '' as $$
declare batch record; dispatched integer := 0;
begin
  if current_user not in ('service_role','postgres') then raise exception 'FORBIDDEN'; end if;
  -- Review-only JEV producers keep their existing authorization expiry.
  with expired as (
    update public.analysis_jev_batch_runs set status='authorization_expired',armed=false,error_code='BATCH_AUTHORIZATION_EXPIRED'
    where purpose='new_reviews' and armed and status='running' and expires_at<=clock_timestamp() returning id
  ) update public.analysis_jev_batch_tasks t set status='unknown',error_code='BATCH_OUTCOME_UNKNOWN_NO_RETRY'
  from expired e where t.run_id=e.id and t.status='reserved' and t.receipt is null;
  for batch in select b.id from public.analysis_jev_batch_runs b
    left join private.manual_report_attempts a on a.source_run_id=b.current_source_run_id
    left join public.historical_report_runs h on h.id=b.current_source_run_id
    where b.armed and b.status='running' and b.expires_at>clock_timestamp()
      and (b.purpose='new_reviews' or h.status in ('queued','running','retry') and a.terminal_at is null
        and (a.deadline_at is null or a.deadline_at>clock_timestamp()))
    order by b.created_at,b.id
  loop
    perform public.jev_batch_wake(batch.id);
    dispatched:=dispatched+1;
  end loop;
  return dispatched;
end
$$;

revoke all on function private.manual_report_restaurant_key(uuid), private.manual_report_accepts_previous_charge(uuid),
  private.wake_manual_report_cleanup(uuid), private.record_manual_report_terminal(), private.expire_manual_report_attempts(),
  public.fail_manual_report_attempt(uuid,text), public.cleanup_manual_report_attempt(uuid), public.wake_due_manual_report_cleanup()
  from public, anon, authenticated, service_role;
grant execute on function private.manual_report_restaurant_key(uuid), private.manual_report_accepts_previous_charge(uuid),
  private.expire_manual_report_attempts(), public.fail_manual_report_attempt(uuid,text),
  public.cleanup_manual_report_attempt(uuid), public.wake_due_manual_report_cleanup() to service_role;

create or replace function public.jev_shared_refresh(p_run uuid) returns text
language plpgsql set search_path = '' as $$
declare
  batch public.analysis_jev_batch_runs;
  consumer uuid;
  ready_count integer;
  total_count integer;
  blocked boolean;
begin
  if current_user not in ('service_role','postgres') then raise exception 'FORBIDDEN'; end if;
  select * into batch from public.analysis_jev_batch_runs where id=p_run;
  if batch.shared_jev_version is null or batch.status<>'running' or not batch.armed then return batch.stage; end if;
  perform pg_advisory_xact_lock(hashtextextended('recent-text-corpus:' || batch.establishment_id::text,0));
  perform pg_advisory_xact_lock(hashtextextended('shared-jev:' || batch.establishment_id::text,0));
  select * into batch from public.analysis_jev_batch_runs where id=p_run for update;
  if not found or batch.status<>'running' or not batch.armed or batch.expires_at<=clock_timestamp() then return batch.stage; end if;
  if exists(select 1 from private.manual_report_attempts a where a.source_run_id=batch.current_source_run_id
    and (a.terminal_at is not null or a.deadline_at<=clock_timestamp())) then return batch.stage; end if;
  consumer:=coalesce(batch.current_source_run_id,batch.id);

  -- Bind the candidate tasks before hashing. An allocated task can be owned
  -- by another compatible producer. Filtering on its run_id would lose that.
  with relevant as materialized (
    select a.identity_sha256,a.task_id from private.shared_jev_consumers c
    join private.shared_jev_analyses a using (identity_sha256)
    where c.consumer_id=consumer and c.expires_at>clock_timestamp() and a.state in ('pending','unknown')
  ), candidates as materialized (
    select t.id,t.projection,t.projection_sha256,t.receipt_sha256 from public.analysis_jev_batch_tasks t
    join (select distinct task_id from relevant) r on r.task_id=t.id
    where t.status='completed' and t.projection->>'parent_receipt_sha256'=t.receipt_sha256
      and t.receipt->>'served_model'='jev-1.13.0'
  ), verified as materialized (
    select c.* from candidates c where public.jls_restaurant_hash(c.projection)=c.projection_sha256
  )
  update private.shared_jev_analyses a set state='ready',result=x.value->'result',
    result_sha256=public.jls_restaurant_hash(x.value->'result'),receipt_sha256=t.receipt_sha256,
    question_keys=x.value->'question_keys',updated_at=clock_timestamp()
  from relevant r join verified t on t.id=r.task_id cross join lateral jsonb_array_elements(t.projection->'rows') x(value)
  where a.identity_sha256=r.identity_sha256 and a.state in ('pending','unknown') and x.value->>'review_id'=a.source_review_id::text;

  update private.shared_jev_analyses a set state=case when t.status='unknown' then 'unknown' else 'failed' end,updated_at=clock_timestamp()
  from private.shared_jev_consumers c,public.analysis_jev_batch_tasks t
  where c.consumer_id=consumer and c.expires_at>clock_timestamp() and a.identity_sha256=c.identity_sha256
    and a.task_id=t.id and a.state='pending' and t.status in ('unknown','invalid_output');
  select count(*),count(*) filter(where a.state='ready'),coalesce(bool_or(a.state in ('unknown','failed','expired')),false)
    into total_count,ready_count,blocked
  from private.shared_jev_consumers c join private.shared_jev_analyses a using(identity_sha256)
  where c.consumer_id=consumer and c.expires_at>clock_timestamp();

  update public.analysis_parallel_reports set statistics=jsonb_set(statistics,'{scope,analysed_text_reviews}',to_jsonb(ready_count))
  where id=batch.report_id;
  if blocked then
    update public.analysis_jev_batch_runs set status='blocked',armed=false,error_code='SHARED_JEV_PREVIOUS_ATTEMPT_BLOCKED' where id=p_run;
    update public.analysis_parallel_reports set state='blocked',error_code='SHARED_JEV_PREVIOUS_ATTEMPT_BLOCKED' where id=batch.report_id;
    return 'blocked';
  end if;
  if ready_count=total_count and batch.stage in ('jev','shared_wait') then
    if batch.purpose='new_reviews' then
      update public.analysis_jev_batch_runs set status='completed',stage='completed',armed=false,completed_at=clock_timestamp() where id=p_run;
      return 'completed';
    end if;
    update public.analysis_jev_batch_runs set stage='prepare_evidence' where id=p_run;
    perform public.jev_batch_wake(p_run);
    return 'prepare_evidence';
  end if;
  if batch.stage='jev' and not exists(select 1 from public.analysis_jev_batch_tasks where run_id=p_run and status<>'completed') then
    update public.analysis_jev_batch_runs set stage='shared_wait' where id=p_run;
    return 'shared_wait';
  end if;
  return batch.stage;
end
$$;

-- Apply small edits to the existing guards and entry points so the existing
-- hashes, authorization and reservations remain the source of truth.
do $migration$
declare d text; anchor text; block_pattern text;
begin
  d := pg_get_functiondef('public.claim_historical_report_jobs(uuid,integer)'::regprocedure);
  anchor := '  perform pg_advisory_xact_lock(hashtextextended(''historical-report-global-capacity'',0));';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_CLAIM_DRIFT'; end if;
  execute replace(d,anchor,'  perform private.expire_manual_report_attempts();' || chr(10) || anchor);

  d := pg_get_functiondef('public.jev_batch_create_current(uuid,jsonb,text)'::regprocedure);
  anchor := 's.created_at+interval ''24 hours''';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_BATCH_DEADLINE_DRIFT'; end if;
  d := replace(d,anchor,'coalesce((select deadline_at from private.manual_report_attempts where source_run_id=p_source),' || anchor || ')');
  anchor := 'perform public.jev_shared_refresh(r);';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_CREATE_REFRESH_DRIFT'; end if;
  execute replace(d,anchor,'');

  d := pg_get_functiondef('public.jev_shared_plan_auto(uuid,jsonb)'::regprocedure);
  anchor := 'perform public.jev_shared_refresh(r.id);';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_PRODUCER_REFRESH_DRIFT'; end if;
  execute replace(d,anchor,'');

  d := pg_get_functiondef('public.retention_batch_allowed(uuid)'::regprocedure);
  anchor := $live$ if not p.enabled then return true;end if;
 select * into b from public.analysis_jev_batch_runs where id=p_run;
 if b.id is null then return false;end if;$live$;
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_RESERVATION_DRIFT'; end if;
  d := replace(d,anchor,$patch$ select * into b from public.analysis_jev_batch_runs where id=p_run;
 if b.id is null or exists(select 1 from private.manual_report_attempts a where a.source_run_id=b.current_source_run_id
  and (a.terminal_at is not null or a.deadline_at<=clock_timestamp())) then return false;end if;
 if not p.enabled then return true;end if;$patch$);
  anchor := 'if exists(select 1 from public.analysis_jev_batch_tasks t join private.provider_attempt_ledger';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_SUPPLIER_FENCE_DRIFT'; end if;
  execute replace(d,anchor,'if not private.manual_report_accepts_previous_charge(b.current_source_run_id) and ' || substring(anchor from 4));

  d := replace(pg_get_functiondef('public.jev_batch_claim(uuid,text)'::regprocedure),'r.expires_at<=now()','r.expires_at<=clock_timestamp()');
  anchor := ' select * into t from public.analysis_jev_batch_tasks';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_JEV_CLAIM_DRIFT'; end if;
  execute replace(d,anchor,$patch$
 if r.current_source_run_id is not null and exists(select 1 from public.analysis_jev_batch_tasks where run_id=p_run and status in('unknown','invalid_output')) then
  update public.analysis_jev_batch_runs set status='blocked',armed=false,error_code='BATCH_INCOMPLETE_NO_SOL',completed_at=now() where id=p_run;
  update public.analysis_parallel_reports set state='blocked',error_code='BATCH_INCOMPLETE_NO_SOL' where id=r.report_id;
  return null;
 end if;
$patch$ || anchor);

  d := pg_get_functiondef('public.jev_batch_claim_sol(uuid,text)'::regprocedure);
  anchor := 'r.expires_at<=now()';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_SOL_DEADLINE_DRIFT'; end if;
  execute replace(d,anchor,'r.expires_at<=clock_timestamp()');

  d := pg_get_functiondef('public.jev_batch_finish(uuid,text,jsonb,jsonb,text)'::regprocedure);
  anchor := ' if r.status<>''running'' then return true;end if;';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_BATCH_FINISH_DRIFT'; end if;
  execute replace(d,anchor,anchor || $patch$
 if exists(select 1 from private.manual_report_attempts a where a.source_run_id=r.current_source_run_id and a.terminal_at is not null) then return true;end if;
 if exists(select 1 from private.manual_report_attempts a where a.source_run_id=r.current_source_run_id and a.deadline_at<=clock_timestamp()) then
  perform public.fail_manual_report_attempt(r.current_source_run_id,'REPORT_ATTEMPT_TIMED_OUT');
  return true;
 end if;
$patch$);

  d := pg_get_functiondef('public.jev_batch_save_projection(uuid,text,jsonb,text,text)'::regprocedure);
  anchor := $lock$perform pg_advisory_xact_lock(hashtextextended('shared-jev:'||(select br.establishment_id::text from public.analysis_jev_batch_runs br join public.analysis_jev_batch_tasks bt on bt.run_id=br.id where bt.id=p_task),0));$lock$;
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_PROJECTION_LOCK_DRIFT'; end if;
  d := replace(d,anchor,replace(anchor,'''shared-jev:''','''recent-text-corpus:''') || ' ' || anchor);
  anchor := ' select * into r from public.analysis_jev_batch_runs where id=t.run_id for update;';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_PROJECTION_DRIFT'; end if;
  d := replace(d,anchor,anchor || $patch$
 if exists(select 1 from private.manual_report_attempts a where a.source_run_id=r.current_source_run_id
  and (a.terminal_at is not null or a.deadline_at<=clock_timestamp())) then return false;end if;
$patch$);
  anchor := ' update public.analysis_jev_batch_tasks set projection=p_body,projection_sha256=p_sha,status=case when p_error is null then ''completed'' else ''invalid_output'' end,error_code=p_error,completed_at=now(),lease_until=null where id=t.id;';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_PROJECTION_FAILURE_DRIFT'; end if;
  d := replace(d,anchor,anchor || $patch$
 if p_error is not null and r.current_source_run_id is not null then
  perform public.fail_manual_report_attempt(r.current_source_run_id,p_error);
 end if;
$patch$);
  anchor := ' if not exists(select 1 from public.analysis_jev_batch_tasks where run_id=r.id and status<>''completed'') then update public.analysis_jev_batch_runs set stage=''prepare_evidence'' where id=r.id;end if;';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_PROJECTION_STAGE_DRIFT'; end if;
  d := replace(d,anchor,replace(anchor,' if not exists',' if r.shared_jev_version is null and not exists'));
  -- A saved projection wakes each consumer. It never runs a consumer's refresh
  -- inside the receipt/projection transaction.
  block_pattern := '[[:space:]]if r.shared_jev_version is not null then update public.analysis_jev_batch_runs set stage=''jev''[[:space:][:print:]]+?[[:space:]]perform public.jev_batch_wake\(br.id\)';
  if d !~ block_pattern then raise exception 'MANUAL_REPORT_PROJECTION_FANOUT_DRIFT'; end if;
  d := regexp_replace(d,block_pattern,chr(10) || ' perform public.jev_batch_wake(br.id)');
  anchor := 'perform public.jev_batch_wake(br.id) from public.analysis_jev_batch_runs br where br.armed';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_PROJECTION_WAKE_DRIFT'; end if;
  execute replace(d,anchor,replace(anchor,'where br.armed','where br.id<>r.id and br.armed'));

  d := pg_get_functiondef('private.pin_shared_jev_request()'::regprocedure);
  anchor := 'new.shared_jev_version=case when new.engine=';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_SHARED_PIN_DRIFT'; end if;
  execute replace(d,anchor,'new.shared_jev_version=case when not private.manual_report_accepts_previous_charge(new.source_run_id) and new.engine=');

  d := pg_get_functiondef('public.sync_current_v2_generation()'::regprocedure);
  anchor := ' if pair.current_source_run_id is null then return new;end if;';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_PUBLICATION_STATUS_DRIFT'; end if;
  execute replace(d,anchor,anchor || $patch$
 if st in ('completed','needs_review') and exists(select 1 from private.manual_report_attempts a where a.source_run_id=pair.current_source_run_id)
  and not exists(select 1 from public.current_report_publications p where p.source_run_id=pair.current_source_run_id and p.report_id=pair.id)
 then st:='invalid_output'; ec:=coalesce(ec,'REPORT_PUBLICATION_NOT_VALIDATED'); end if;
$patch$);

  d := pg_get_functiondef('private.store_current_report_publication(jsonb,jsonb,timestamptz,boolean)'::regprocedure);
  block_pattern := ' if changed>0 then[[:space:][:print:]]+? end if;[[:space:]]+ return changed>0;';
  if d !~ block_pattern or strpos(d,'SUPERSEDED_REPORT')=0 then raise exception 'MANUAL_REPORT_PUBLICATION_CLEANUP_DRIFT'; end if;
  execute regexp_replace(d,block_pattern,' return changed>0;');

  d := pg_get_functiondef('private.capture_current_report_publication()'::regprocedure);
  anchor := ' if new.current_source_run_id is not null and new.state=';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_PUBLICATION_TRIGGER_DRIFT'; end if;
  execute replace(d,anchor,' if new.current_source_run_id::text=current_setting(''home.manual_report_cleanup'',true) then return new;end if;' || chr(10) || anchor);

  d := pg_get_functiondef('private.retention_retire_source(uuid,text)'::regprocedure);
  anchor := ' select * into s from public.historical_report_runs where id=p_source;';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_RETENTION_SCOPE_DRIFT'; end if;
  execute replace(d,anchor,$patch$
 if p_reason in ('CORPUS_REVIEW_REMOVED','CORPUS_CHANGED','REVIEW_METADATA_CHANGED','SUPERSEDED_REPORT','SHARED_FROZEN_DATA_EXPIRED')
  and exists(select 1 from private.manual_report_attempts where source_run_id=p_source) then return false; end if;
$patch$ || anchor);

  d := pg_get_functiondef('public.maintain_recent_review_corpora()'::regprocedure);
  block_pattern := ' for s in select old.id source_id[[:space:][:print:]]+?loop perform private.retention_retire_source\(s.source_id,''SUPERSEDED_REPORT''\);end loop;';
  if d !~ block_pattern then raise exception 'MANUAL_REPORT_RETENTION_SWEEP_DRIFT'; end if;
  execute regexp_replace(d,block_pattern,'');

  -- Keep the existing expiry of non-report review-analysis data. It is run
  -- separately from #36, without the expired-report loop.
  d := pg_get_functiondef('private.cleanup_shared_jev()'::regprocedure);
  block_pattern := ' for r in select s.id from public.historical_report_runs s[[:space:][:print:]]+?loop perform private.retention_retire_source\(r.id,''SHARED_FROZEN_DATA_EXPIRED''\);end loop;';
  if d !~ block_pattern then raise exception 'MANUAL_REPORT_SHARED_CLEANUP_DRIFT'; end if;
  d := regexp_replace(d,block_pattern,'');
  anchor := ' for r in select br.id from public.analysis_jev_batch_runs br where purpose=''new_reviews'' and expires_at<=clock_timestamp()';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_SHARED_EXPIRY_DRIFT'; end if;
  execute replace(d,anchor,anchor || $patch$
  and not exists(select 1 from private.shared_jev_consumers c join private.shared_jev_analyses a using(identity_sha256)
    join public.analysis_jev_batch_tasks t on t.id=a.task_id
    where t.run_id=br.id and c.consumer_id<>br.id and c.expires_at>clock_timestamp())
$patch$);

  d := pg_get_functiondef('public.guard_report_request()'::regprocedure);
  anchor := ' if tg_op=''DELETE'' or ';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_REQUEST_CLEANUP_GUARD_DRIFT'; end if;
  execute replace(d,anchor,$patch$
 if tg_op='UPDATE' and current_user in ('postgres','supabase_admin')
  and old.source_run_id::text=current_setting('home.manual_report_cleanup',true)
  and new.comparison_id is null and (to_jsonb(new)-'comparison_id')=(to_jsonb(old)-'comparison_id') then return new; end if;
$patch$ || anchor);

  d := pg_get_functiondef('public.guard_parallel_history()'::regprocedure);
  anchor := ' if old.derived_report is not null';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_HISTORY_CLEANUP_GUARD_DRIFT'; end if;
  execute replace(d,anchor,$patch$
 if current_user in ('postgres','supabase_admin') and old.current_source_run_id::text=current_setting('home.manual_report_cleanup',true)
  and old.state='completed' and new.raw_response is null and (to_jsonb(new)-'raw_response')=(to_jsonb(old)-'raw_response') then return new; end if;
$patch$ || anchor);

  d := pg_get_functiondef('public.guard_current_v2_snapshot()'::regprocedure);
  anchor := ' if old.snapshot?''reviews''';
  if strpos(d,anchor)=0 then raise exception 'MANUAL_REPORT_SNAPSHOT_CLEANUP_GUARD_DRIFT'; end if;
  execute replace(d,anchor,$patch$
 if current_user in ('postgres','supabase_admin') and old.id::text=current_setting('home.manual_report_cleanup',true)
  and old.status in ('completed','failed') and (to_jsonb(new)-array['snapshot','findings','classifications'])=(to_jsonb(old)-array['snapshot','findings','classifications'])
 then return new; end if;
$patch$ || anchor);
end
$migration$;
