-- Initialize only on the authorized production project after installing the
-- nightly worker, manifest tables and private bucket.
begin;
set local lock_timeout='500ms';
set local statement_timeout='6s';

do $$
declare
  token text := replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  expected integer;
begin
  if not exists(select from storage.buckets where id='helpeat-outing-regional-v2' and not public) then
    raise exception 'Private Helpeat Storage bucket is missing';
  end if;
  select count(*) into expected from public.establishments where active;
  if expected=0 or not coalesce((select outing_active from private.helpeat_common_rollout),false)
    or not exists(select from private.helpeat_common_publication where enabled and terms is not null)
    or (select count(*) from public.establishments e join private.helpeat_common_catalog c
      on c.establishment_id=e.id where e.active)<>expected then
    raise exception 'The common catalogue is not ready for the initial capture';
  end if;
  perform vault.create_secret(token,'helpeat-outing-night-storage-v1','Admission secret for the Helpeat nightly worker');
  insert into helpeat_nightly.settings(bucket,endpoint,secret_name,fingerprint,source_ready,bootstrap_expected)
    values('helpeat-outing-regional-v2',
      'https://ihuztjkblywzjdruusdj.supabase.co/functions/v1/helpeat-outing-night-worker',
      'helpeat-outing-night-storage-v1',encode(sha256(convert_to(token,'UTF8')),'hex'),true,expected);
end;
$$;

create function helpeat_nightly.production_tick()
returns text language plpgsql set search_path='' as $$
declare
  run_at timestamptz := statement_timestamp();
begin
  if helpeat_nightly.night(run_at) is null then return 'daylight'; end if;
  if not exists(select from private.helpeat_outing_national_active)
    and exists(select from helpeat_nightly.settings where enabled and draft is null) then
    -- An establishment may be activated or withdrawn between installation
    -- and the first night. The bootstrap barrier uses the current source size.
    with live as (select nullif(count(*),0)::int expected from public.establishments where active),
    changed as (
      select s.singleton,live.expected from helpeat_nightly.settings s cross join live
      where s.enabled and s.draft is null and s.ticket is null and s.bootstrap_expected is distinct from live.expected
      for update of s skip locked
    )
    update helpeat_nightly.settings s set bootstrap_expected=changed.expected
    from changed where s.singleton=changed.singleton;
  end if;
  return helpeat_nightly.tick(run_at);
end;
$$;

revoke all on function helpeat_nightly.production_tick() from public,anon,authenticated,service_role;
commit;
