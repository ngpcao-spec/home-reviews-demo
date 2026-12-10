-- Installation keeps both readers on their previous source. Only the database
-- operator may activate a reader after the shadow build passes parity checks.
begin;
set local lock_timeout='3s';

create table private.helpeat_common_rollout (
  singleton boolean primary key default true check(singleton),
  daily_active boolean not null default false,
  outing_active boolean not null default false
);
insert into private.helpeat_common_rollout default values;
alter table private.helpeat_common_rollout enable row level security;
revoke all on private.helpeat_common_rollout from public,anon,authenticated,service_role;

do $$
declare
  original text;
begin
  original:=pg_get_functiondef('private.helpeat_catalog_revision()'::regprocedure);
  execute replace(original,'FUNCTION private.helpeat_catalog_revision()',
    'FUNCTION private.helpeat_legacy_catalog_revision()');
  original:=pg_get_functiondef('private.helpeat_projected_catalog()'::regprocedure);
  execute replace(original,'FUNCTION private.helpeat_projected_catalog()',
    'FUNCTION private.helpeat_legacy_projected_catalog()');
end;
$$;
revoke all on function private.helpeat_legacy_catalog_revision(),private.helpeat_legacy_projected_catalog()
  from public,anon,authenticated,service_role;

create or replace function private.helpeat_catalog_revision()
returns text language sql stable set search_path='' as $$
  select case when daily_active then private.helpeat_common_daily_revision()
    else private.helpeat_legacy_catalog_revision() end
  from private.helpeat_common_rollout;
$$;

create or replace function private.helpeat_projected_catalog()
returns jsonb language sql stable set search_path='' as $$
  select case when daily_active then private.helpeat_common_daily()
    else private.helpeat_legacy_projected_catalog() end
  from private.helpeat_common_rollout;
$$;

create function public.helpeat_outing_catalog(p_language text)
returns table(catalogue json,revision bigint,projected boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if (select outing_active from private.helpeat_common_rollout) then
    return query select c.catalogue,c.revision,c.projected from private.helpeat_common_outing(p_language) c;
  else
    return query select public.restaurant_light_v12_helpeat_source(p_language)::json,null::bigint,false;
  end if;
end;
$$;
revoke all on function public.helpeat_outing_catalog(text) from public,anon,authenticated,service_role;
grant execute on function public.helpeat_outing_catalog(text) to service_role;

create function private.helpeat_common_set_reader(p_reader text,p_enabled boolean)
returns boolean language plpgsql set search_path='' as $$
declare
  parity boolean;
  state private.helpeat_common_rollout;
begin
  if p_reader is null or p_reader not in ('daily','outing') or p_enabled is null then
    raise exception 'HELPEAT_COMMON_INVALID_READER' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('helpeat-common-reader:'||p_reader,0));
  -- Outing can return to the incumbent source even while a report worker
  -- holds the publication lock. Previous switch commands are still serialized.
  if p_reader='outing' and not p_enabled then
    update private.helpeat_common_rollout set outing_active=false where outing_active;
    return false;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('helpeat-common-catalog',0));
  select * into state from private.helpeat_common_rollout;

  if p_reader='outing' then
    if state.outing_active then return true; end if;
    -- Both languages and the complete queue are checked in one snapshot.
    select v.projected and f.projected and not exists(
      select from private.helpeat_common_changes q where q.mask & 7 > 0
    ) and v.catalogue::jsonb=public.restaurant_light_v12_helpeat_source('vi')
      and f.catalogue::jsonb=public.restaurant_light_v12_helpeat_source('fr')
    into parity from private.helpeat_common_outing('vi') v
    cross join private.helpeat_common_outing('fr') f;
    if parity is distinct from true then raise exception 'HELPEAT_OUTING_PARITY_REQUIRED' using errcode='55000'; end if;
    update private.helpeat_common_rollout set outing_active=true;
    return true;
  end if;

  if state.daily_active=p_enabled then return p_enabled; end if;
  -- Coordinate with the existing Daily job during the rollback window.
  perform pg_advisory_xact_lock(hashtextextended('helpeat-catalog-projection',0));
  if p_enabled then
    select private.helpeat_common_daily_revision() is not null
      and private.helpeat_legacy_catalog_revision() is not null
      and not exists(select from private.helpeat_common_changes where mask & 11 > 0)
      and not exists(select from private.helpeat_catalog_changes)
      and p.payload=private.helpeat_legacy_projected_catalog()
      and p.payload=private.helpeat_build_catalog_projection(null)
    into parity from (select private.helpeat_common_daily() payload) p;
    if parity is distinct from true then raise exception 'HELPEAT_DAILY_PARITY_REQUIRED' using errcode='55000'; end if;
    -- An equal publication can take the legacy revision without invalidating
    -- the current Daily catalogue or the preparations that reference it.
    update private.helpeat_common_publication
    set daily_revision=(select revision from private.helpeat_catalog_publication);
  else
    if private.helpeat_legacy_catalog_revision() is null or exists(select from private.helpeat_catalog_changes) then
      perform private.helpeat_set_catalog_projection(true);
    end if;
    -- Diverging publication counters must never identify different content
    -- with the same Daily cache token after switching back.
    if private.helpeat_legacy_projected_catalog() is distinct from private.helpeat_common_daily()
      or private.helpeat_legacy_catalog_revision() is distinct from private.helpeat_common_daily_revision() then
      update private.helpeat_catalog_publication
      set revision=greatest(revision,(select daily_revision from private.helpeat_common_publication))+1;
    end if;
  end if;
  update private.helpeat_common_rollout set daily_active=p_enabled;
  return p_enabled;
end;
$$;
revoke all on function private.helpeat_common_set_reader(text,boolean) from public,anon,authenticated,service_role;

commit;
