-- Read only on Helpeat-Test. SQL totals are no-reset statement counters.
with http as materialized (
  select d.*,(body->>'elapsed_ms')::numeric edge_wall_ms,(body->>'compile_ms')::numeric compile_ms,
    (body->>'heap_bytes')::bigint heap_bytes,(body->>'cpu_ms')::numeric cpu_ms
  from helpeat_night_now.dispatch d
), edge as (
  select step,kind,status,count(*) calls,min(sent_at) first_at,max(received_at) last_response_record_at,
    sum(coalesce((body->>'claimed')::int,0)) claimed,sum(coalesce((body->>'completed')::int,0)) completed,
    sum(coalesce((body->>'retries')::int,0)) retried, max(coalesce((body->>'leased')::int,0)) interrupted_leases,
    sum(coalesce((body->>'reusedProofs')::int,0)) reused_proofs,
    sum(coalesce((body->>'reusedRankings')::int,0)) reused_rankings,
    sum(coalesce((body->>'fragments')::int,0)) fragments, sum(coalesce((body->>'object_bytes')::bigint,0)) fragment_bytes,
    count(cpu_ms) cpu_measured_calls,round(sum(cpu_ms),3) edge_cpu_ms,
    sum(coalesce((body->>'provider_calls')::int,0)) provider_calls,max(heap_bytes) heap_sample_max,
    round(sum(compile_ms),3) compile_total_ms,
    round(percentile_cont(.5) within group(order by edge_wall_ms)::numeric,3) edge_p50_ms,
    round(percentile_cont(.95) within group(order by edge_wall_ms)::numeric,3) edge_p95_ms,round(max(edge_wall_ms),3) edge_max_ms
  from http group by 1,2,3
), ticks as (
  select step,phase,count(*) calls,round(sum(wall_ms),3) total_ms,round(max(wall_ms),3) max_ms from helpeat_night_now.ticks group by 1,2
), sql_named as (
  select case
    when query like '%helpeat_now_authorize%' then 'authorize'
    when query like '%helpeat_now_claim%' then 'claim'
    when query like '%helpeat_now_proofs%' then 'proofs'
    when query like '%helpeat_now_finish%' then 'finish'
    when query like '%helpeat_now_fragment_finish%' then 'fragment_finish'
    when query like '%helpeat_now_fragment%' then 'fragment'
    when query like '%helpeat_now_complete%' then 'complete'
    when query like '%helpeat_now_nudge%' then 'nudge'
    when query like '%helpeat_now_interrupt%' then 'interrupt'
    when btrim(lower(query),' ;')='select helpeat_night_now.drive()' then 'cron_driver'
    end operation,calls,total_exec_time,shared_blks_read,shared_blks_hit,temp_blks_written,wal_bytes
  from extensions.pg_stat_statements
  where query not ilike '%pg_stat_statements%' and query not ilike '%create function%'
), sql_total as (
  select operation,sum(calls) calls,round(sum(total_exec_time)::numeric,3) total_exec_ms,
    sum(shared_blks_read) blocks_read,sum(shared_blks_hit) blocks_hit,sum(temp_blks_written) temp_blocks_written,
    sum(wal_bytes) wal_bytes from sql_named where operation is not null group by operation
)
select clock_timestamp() captured_at,to_jsonb(c) recipe,s.requests,s.enabled,
  (select jsonb_agg(to_jsonb(r)||jsonb_build_object(
    'elapsed_ms',round(extract(epoch from finished_at-started_at)*1000,3),
    'wal_delta_bytes',pg_wal_lsn_diff((checkpoint_after->>'lsn')::pg_lsn,(checkpoint_before->>'lsn')::pg_lsn)
  ) order by step) from helpeat_night_now.results r) results,
  (select jsonb_agg(to_jsonb(a) order by step,kind,status) from edge a) edge,
  (select jsonb_agg(to_jsonb(a) order by step,phase) from ticks a) ticks,
  (select jsonb_agg(to_jsonb(a) order by operation) from sql_total a) sql,
  (select jsonb_agg(to_jsonb(a) order by at) from helpeat_night_now.ticks a where error is not null) errors,
  (select jsonb_agg(to_jsonb(a)-'ticket' order by sent_at) from http a where status is distinct from 200) failed_or_pending_dispatches,
  (select jsonb_agg(to_jsonb(a)-'ticket' order by step) from helpeat_night_now.fault a) fault,
  (select jsonb_agg(to_jsonb(e) order by service_day) from helpeat_night_now_native.helpeat_outing_national_event e) publications,
  (select jsonb_agg(jsonb_build_object('jobid',jobid,'name',jobname,'schedule',schedule,'digest',md5(command)) order by jobid)
   from cron.job where active) active_crons,
  (select not public from storage.buckets where id=s.bucket) private_bucket,
  (select count(*) from storage.objects where bucket_id=s.bucket) stored_objects,
  (select coalesce(sum((metadata->>'size')::bigint),0) from storage.objects where bucket_id=s.bucket) stored_bytes,
  exists(select from vault.secrets where name=s.secret_name) recipe_secret_exists
from helpeat_night_now.recipe c cross join helpeat_night_now.settings s;
