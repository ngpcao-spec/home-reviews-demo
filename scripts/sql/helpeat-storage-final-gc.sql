-- The fixture only retires named test objects. Old rehearsal and benchmark
-- manifests, including the previous release and its pins, keep their references.
create table helpeat_storage_final.garbage (
  sha text primary key check(sha ~ '^[0-9a-f]{64}$'),
  eligible_at timestamptz not null,
  lease_until timestamptz,
  removed_at timestamptz
);

create function public.helpeat_storage_final_gc_claim(p_limit integer)
returns text[] language plpgsql security definer set search_path='' as $$
declare keys text[];
begin
  with selected as (
    select g.sha from helpeat_storage_final.garbage g where g.eligible_at<=statement_timestamp()
      and g.removed_at is null and (g.lease_until is null or g.lease_until<=statement_timestamp())
      and not exists(select from helpeat_regional_storage.entries e
        join helpeat_regional_storage.releases r on r.publication=e.publication
        where r.bucket='helpeat-test-regional-v2' and g.sha in (e.index_sha,e.discovery_sha,e.detail_sha))
      and not exists(select from helpeat_regional_storage.chunks c
        join helpeat_regional_storage.releases r on r.publication=c.publication
        where r.bucket='helpeat-test-regional-v2' and c.metadata->'asset'->>'sha'=g.sha)
    order by g.eligible_at,g.sha limit greatest(0,least(coalesce(p_limit,0),8)) for update of g skip locked
  ), leased as (
    update helpeat_storage_final.garbage g set lease_until=statement_timestamp()+interval '2 minutes'
    from selected s where g.sha=s.sha returning g.sha
  ) select coalesce(array_agg(sha),array[]::text[]) into keys from leased;
  return keys;
end;
$$;

create function public.helpeat_storage_final_gc_finish(p_keys text[])
returns integer language plpgsql security definer set search_path='' as $$
declare done integer;
begin
  if cardinality(p_keys)>8 then return 0; end if;
  update helpeat_storage_final.garbage g set removed_at=statement_timestamp(),lease_until=null
  where g.sha=any(p_keys) and g.removed_at is null and g.lease_until>statement_timestamp()
    and not exists(select from storage.objects o where o.bucket_id='helpeat-test-regional-v2' and o.name='v2/'||g.sha||'.gz');
  get diagnostics done=row_count;
  return done;
end;
$$;

revoke all on function public.helpeat_storage_final_gc_claim(integer) from public,anon,authenticated;
revoke all on function public.helpeat_storage_final_gc_finish(text[]) from public,anon,authenticated;
grant execute on function public.helpeat_storage_final_gc_claim(integer) to service_role;
grant execute on function public.helpeat_storage_final_gc_finish(text[]) to service_role;
