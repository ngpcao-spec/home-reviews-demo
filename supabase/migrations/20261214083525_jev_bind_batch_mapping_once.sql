begin;
set local lock_timeout = '2s';

create or replace function private.shared_jev_bind(p_consumer uuid, p_run uuid, p_planned jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  ids jsonb;
  actual jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('shared-jev:' || (
    select establishment_id::text from public.analysis_jev_batch_runs where id = p_run
  ), 0));

  select coalesce(jsonb_agg(c.review_id::text order by c.review_id::text), '[]') into ids
  from private.shared_jev_consumers c
  join private.shared_jev_analyses a using (identity_sha256)
  where c.consumer_id = p_consumer and a.owner_consumer = p_consumer
    and a.state = 'pending' and a.task_id is null;

  select coalesce(jsonb_agg(value order by value), '[]') into actual
  from jsonb_array_elements(p_planned);
  if ids is distinct from actual then
    raise exception 'SHARED_JEV_PLAN_OWNERSHIP_CHANGED';
  end if;

  -- Each review has several categories in the immutable task mapping.
  with task_reviews as materialized (
    select distinct t.id as task_id, t.request_sha256, entry.value->>'review_id' as review_id
    from public.analysis_jev_batch_tasks t
    cross join lateral jsonb_each(t.mapping) entry
    where t.run_id = p_run
  )
  update private.shared_jev_analyses a
  set task_id = t.task_id, source_review_id = c.review_id, request_sha256 = t.request_sha256
  from private.shared_jev_consumers c
  join task_reviews t on t.review_id = c.review_id::text
  where c.consumer_id = p_consumer and a.identity_sha256 = c.identity_sha256
    and a.owner_consumer = p_consumer and a.task_id is null;

  if exists (
    select 1 from private.shared_jev_consumers c
    join private.shared_jev_analyses a using (identity_sha256)
    where c.consumer_id = p_consumer and a.owner_consumer = p_consumer
      and a.state = 'pending' and a.task_id is null
  ) then
    raise exception 'SHARED_JEV_TASK_BINDING_MISSING';
  end if;
end;
$$;

commit;
