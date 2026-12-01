-- Targeted operation to run only after deploying the manual-report lifecycle.
-- Any change in the observed report state stops this operation for review.
begin;
set local lock_timeout = '2s';

do $$
declare
  source_id constant uuid := 'e9a91e11-0c7a-466f-8a12-3383a4605bb9';
  request_id constant uuid := '5c9cdcb7-a217-4965-ab95-85f513a9ab0e';
  batch_id constant uuid := '10763003-1c00-4ef9-9b32-e6be85912eac';
  first_lot_id constant uuid := '737f98b9-39b1-4351-b77f-9d9c3687762b';
  report public.historical_report_runs;
  batch public.analysis_jev_batch_runs;
  unsent_lots integer[];
begin
  select * into strict report from public.historical_report_runs where id=source_id;
  perform pg_advisory_xact_lock(hashtextextended('recent-text-corpus:' || report.establishment_id::text,0));
  select * into strict report from public.historical_report_runs where id=source_id;

  if report.status='failed' and report.error_code in ('REPORT_JEV_REFRESH_INTERRUPTED','REPORT_ATTEMPT_TIMED_OUT') then
    return;
  end if;
  if report.status<>'running'
    or not exists(select 1 from public.report_generation_requests r where r.id=request_id and r.source_run_id=source_id)
    or exists(select 1 from public.current_report_publications p where p.source_run_id=source_id)
  then raise exception 'JJ_REPORT_STATE_CHANGED'; end if;

  select * into strict batch from public.analysis_jev_batch_runs where id=batch_id and current_source_run_id=source_id for update;
  if report.lease_until>clock_timestamp() or batch.sol_lease_until>clock_timestamp()
    or exists(select 1 from public.analysis_jev_batch_tasks t where t.run_id=batch_id and t.lease_until>clock_timestamp())
  then raise exception 'JJ_REPORT_EXECUTION_ACTIVE'; end if;
  if batch.status<>'running' or batch.stage<>'jev' or not batch.armed or batch.sol_request_count<>0
    or not exists(select 1 from public.analysis_jev_batch_tasks t where t.id=first_lot_id and t.run_id=batch_id
      and t.number=1 and t.reviews=50 and t.status='received' and t.request_count=1
      and t.receipt->>'http_status'='200' and t.receipt->>'served_model'='jev-1.13.0' and t.projection is null)
    or (select count(*) from public.analysis_jev_batch_tasks t where t.run_id=batch_id)<>3
  then raise exception 'JJ_REPORT_BATCH_STATE_CHANGED'; end if;

  select array_agg(t.reviews::integer order by t.number) into unsent_lots
  from public.analysis_jev_batch_tasks t where t.run_id=batch_id and t.number in (2,3)
    and t.status='pending' and t.request_count=0 and t.receipt is null;
  if unsent_lots is distinct from array[50,23] then raise exception 'JJ_REPORT_UNSENT_LOTS_CHANGED'; end if;

  if not public.fail_manual_report_attempt(source_id,'REPORT_JEV_REFRESH_INTERRUPTED')
  then raise exception 'JJ_REPORT_COULD_NOT_MARK_FAILED'; end if;
end
$$;

commit;
