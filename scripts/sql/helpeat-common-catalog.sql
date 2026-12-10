-- Isolated comparison only. Install the shared builder adapters before this file.
begin;

create table private.helpeat_common_catalog (
  establishment_id uuid primary key,
  place_id text,
  daily jsonb,
  outing_core text not null,
  rating jsonb not null default '{"homeScore":null,"homeScoreMax":5,"homeReviewCount":0}',
  reports_vi text not null default '[]',
  reports_fr text
);
create table private.helpeat_common_publication (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default true,
  daily_revision bigint not null default 0,
  outing_revision bigint not null default 0,
  reconciled_at timestamptz,
  reports_reconciled_at timestamptz,
  terms text
);
insert into private.helpeat_common_publication default values;

-- 1 = establishment/menu, 2 = retained rating, 4 = reports, 8 = Daily images.
create sequence private.helpeat_common_change_id;
create table private.helpeat_common_changes (
  establishment_id uuid primary key,
  change_id bigint not null default nextval('private.helpeat_common_change_id'),
  mask integer not null check (mask between 1 and 15),
  report_attempts integer not null default 0 check(report_attempts between 0 and 10),
  report_retry_at timestamptz,
  report_error text check(report_error ~ '^[0-9A-Z]{5}$')
);

create function private.helpeat_common_write_reports(p_ids uuid[])
returns table(report_count integer,changed boolean)
language sql set search_path='' as $$
  with source as materialized (
    select establishment_id,vi::text vi,nullif(fr,vi)::text fr
    from private.helpeat_common_build_reports(p_ids)
  ), updated as (
    update private.helpeat_common_catalog c set reports_vi=s.vi,reports_fr=s.fr from source s
    where c.establishment_id=s.establishment_id and (c.reports_vi,c.reports_fr) is distinct from (s.vi,s.fr)
    returning 1
  )
  select (select count(*)::int from source),exists(select from updated);
$$;

create function private.helpeat_common_refresh(p_force boolean default false,p_batch integer default 20,p_phase text default 'all')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  sentinel constant uuid := '00000000-0000-0000-0000-000000000000';
  ratings_keys constant text[] := array['homeScore','homeScoreMax','homeReviewCount'];
  state private.helpeat_common_publication;
  phase_mask integer := case p_phase when 'all' then 15 when 'core' then 11 when 'reports' then 4 end;
  core_rebuild boolean;
  reports_rebuild boolean;
  rebuild boolean;
  global_mask integer;
  taken jsonb;
  menu_ids uuid[];
  rating_ids uuid[];
  report_ids uuid[];
  daily_before jsonb;
  daily_after jsonb;
  next_terms text;
  menu_rows jsonb;
  menu_rows_count integer := 0;
  offer_count integer := 0;
  rated integer := 0;
  reports integer := 0;
  removed integer := 0;
  outing_changed boolean := false;
  affects_daily boolean;
  report_id uuid;
  report_result record;
  report_sqlstate text;
  failures jsonb := '[]'::jsonb;
begin
  if phase_mask is null then raise exception 'HELPEAT_COMMON_INVALID_PHASE' using errcode='22023'; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('helpeat-common-catalog',0)) then return null; end if;
  select * into state from private.helpeat_common_publication;
  if not state.enabled then return null; end if;

  core_rebuild := phase_mask & 11 > 0 and (p_force or state.reconciled_at is null or state.terms is null
    or state.reconciled_at <= statement_timestamp()-interval '6 hours');
  reports_rebuild := phase_mask & 4 > 0 and (p_force or state.reports_reconciled_at is null
    or state.reports_reconciled_at <= statement_timestamp()-interval '6 hours');
  rebuild := core_rebuild or reports_rebuild;
  select coalesce(jsonb_agg(to_jsonb(changes)),'[]'::jsonb) into taken
  from (
    select q.establishment_id,q.change_id,w.mask
    from private.helpeat_common_changes q
    cross join lateral (select q.mask & phase_mask & case when not p_force
      and q.report_retry_at>statement_timestamp() then 11 else 15 end mask) w
    where w.mask>0
    order by (q.establishment_id=sentinel) desc,(w.mask & 11 > 0) desc,q.change_id
    limit case when rebuild then null else greatest(1,least(100,p_batch)) end) changes;
  if not rebuild and taken='[]' then return null; end if;
  select coalesce(max(mask) filter(where establishment_id=sentinel),0),
    array_agg(establishment_id) filter(where establishment_id<>sentinel and mask & 9 >0),
    array_agg(establishment_id) filter(where establishment_id<>sentinel and mask & 2 >0),
    array_agg(establishment_id) filter(where establishment_id<>sentinel and mask & 4 >0)
  into global_mask,menu_ids,rating_ids,report_ids
  from jsonb_to_recordset(taken) q(establishment_id uuid,mask integer);
  if core_rebuild then global_mask:=global_mask|3; end if;
  if reports_rebuild then global_mask:=global_mask|4; end if;
  if menu_ids is not null then
    select array_agg(distinct id) into menu_ids from (
      select unnest(menu_ids) id
      union all
      select other.establishment_id from private.helpeat_menu_cleanup_lots one
      join private.helpeat_menu_cleanup_lots other using(batch_id) where one.establishment_id=any(menu_ids)
    ) partners;
  end if;

  -- Use the legacy Daily visibility and revision semantics. Only the small
  -- Daily payload is read here. Large report fragments are separate TOAST values.
  affects_daily := global_mask & 11 > 0 or menu_ids is not null or rating_ids is not null;
  if affects_daily then
    select jsonb_object_agg(establishment_id,jsonb_build_array(place_id,daily))
    into daily_before from private.helpeat_common_catalog where daily is not null;
  end if;
  next_terms:=state.terms;
  if global_mask & 9 > 0 or menu_ids is not null then
    if global_mask & 1 > 0 then next_terms:=private.helpeat_common_terms()::text; end if;
    select coalesce(jsonb_agg(to_jsonb(m)),'[]'::jsonb),count(*)::int,coalesce(max(m.offer_scopes),0)
    into menu_rows,menu_rows_count,offer_count
    from private.helpeat_common_build_menus(case when global_mask & 9 > 0 then null else menu_ids end) m;
    select exists(
      select from jsonb_to_recordset(menu_rows) m(establishment_id uuid,outing jsonb)
      left join private.helpeat_common_catalog c using(establishment_id)
      where c.outing_core is distinct from m.outing::text
    ) into outing_changed;
    insert into private.helpeat_common_catalog as c(establishment_id,place_id,daily,outing_core)
    select m.establishment_id,m.place_id,m.daily || coalesce(old.rating,'{"homeScore":null,"homeScoreMax":5,"homeReviewCount":0}'),
      m.outing::text from jsonb_to_recordset(menu_rows) m(establishment_id uuid,place_id text,daily jsonb,outing jsonb)
    left join private.helpeat_common_catalog old using(establishment_id)
    on conflict(establishment_id) do update set place_id=excluded.place_id,daily=excluded.daily,outing_core=excluded.outing_core
    where (c.place_id,c.daily,c.outing_core) is distinct from (excluded.place_id,excluded.daily,excluded.outing_core);
    delete from private.helpeat_common_catalog c where (global_mask & 9 > 0 or c.establishment_id=any(menu_ids))
      and not exists (select from jsonb_to_recordset(menu_rows) m(establishment_id uuid) where m.establishment_id=c.establishment_id);
    get diagnostics removed=row_count;
  end if;

  if global_mask & 2 > 0 or rating_ids is not null then
    with base as (
      select jsonb_build_object('restaurants',coalesce(jsonb_agg(jsonb_build_object('id',establishment_id)),'[]')) value
      from private.helpeat_common_catalog where global_mask & 2 > 0 or establishment_id=any(rating_ids)
    ), ratings as materialized (
      select (v->>'id')::uuid id,v-'id' rating
      from base cross join lateral jsonb_array_elements(private.helpeat_add_review_ratings(base.value)->'restaurants') v
    ), updated as (
      update private.helpeat_common_catalog c
      set rating=r.rating,daily=(c.daily-ratings_keys)||r.rating from ratings r
      where c.establishment_id=r.id and c.rating is distinct from r.rating returning 1
    )
    select (select count(*) from ratings),outing_changed or exists(select from updated) into rated,outing_changed;
  end if;

  if global_mask & 4 > 0 or report_ids is not null then
    if global_mask & 4 > 0 then
      select array_agg(e.id order by e.id) into report_ids from public.establishments e
      where e.active and (p_force or not exists(select from private.helpeat_common_changes q
        where q.establishment_id=e.id and q.report_retry_at>statement_timestamp()));
    end if;
    if report_ids is not null then
      begin
        select * into report_result from private.helpeat_common_write_reports(report_ids);
        reports:=report_result.report_count;
        outing_changed:=outing_changed or report_result.changed;
      exception when data_exception or raise_exception then
        -- A data error rolls back only this attempted report batch. Retry the
        -- healthy venues and retain a private, bounded retry for the others.
        foreach report_id in array report_ids loop
          begin
            select * into report_result from private.helpeat_common_write_reports(array[report_id]);
            reports:=reports+report_result.report_count;
            outing_changed:=outing_changed or report_result.changed;
          exception when data_exception or raise_exception then
            get stacked diagnostics report_sqlstate=returned_sqlstate;
            failures:=failures||jsonb_build_array(jsonb_build_object('id',report_id,'code',report_sqlstate));
          end;
        end loop;
      end;
    end if;
  end if;

  if affects_daily then
    select jsonb_object_agg(establishment_id,jsonb_build_array(place_id,daily))
    into daily_after from private.helpeat_common_catalog where daily is not null;
  end if;
  update private.helpeat_common_publication p set
    daily_revision=p.daily_revision+case when daily_before is distinct from daily_after then 1 else 0 end,
    outing_revision=p.outing_revision+case when outing_changed or removed>0 or next_terms is distinct from state.terms then 1 else 0 end,
    terms=next_terms,
    reconciled_at=case when core_rebuild then statement_timestamp() else p.reconciled_at end,
    reports_reconciled_at=case when reports_rebuild then statement_timestamp() else p.reports_reconciled_at end;
  -- Never acknowledge an event superseded during the build.
  delete from private.helpeat_common_changes c using jsonb_to_recordset(taken) q(establishment_id uuid,change_id bigint,mask integer)
  where (c.establishment_id,c.change_id)=(q.establishment_id,q.change_id) and c.mask & ~q.mask=0
    and not exists(select from jsonb_to_recordset(failures) f(id uuid) where f.id=c.establishment_id);
  update private.helpeat_common_changes c
  set mask=(c.mask & ~q.mask)|case when f.id is not null then 4 else 0 end,
    report_attempts=case when f.id is not null then least(c.report_attempts+1,10)
      when q.mask & 4 > 0 then 0 else c.report_attempts end,
    report_retry_at=case when f.id is not null then statement_timestamp()+
      make_interval(mins=>least(60,1<<c.report_attempts))
      when q.mask & 4 > 0 then null else c.report_retry_at end,
    report_error=case when f.id is not null then f.code when q.mask & 4 > 0 then null else c.report_error end
  from jsonb_to_recordset(taken) q(establishment_id uuid,change_id bigint,mask integer)
  left join jsonb_to_recordset(failures) f(id uuid,code text) on f.id=q.establishment_id
  where (c.establishment_id,c.change_id)=(q.establishment_id,q.change_id);
  -- A full reconciliation can discover an error with no per-venue queue row.
  -- Never replace a newer report event already enqueued by a source writer.
  insert into private.helpeat_common_changes as c(establishment_id,mask,report_attempts,report_retry_at,report_error)
  select f.id,4,1,statement_timestamp()+interval '1 minute',f.code from jsonb_to_recordset(failures) f(id uuid,code text)
  order by f.id
  on conflict(establishment_id) do update set mask=c.mask|4,report_attempts=excluded.report_attempts,
    report_retry_at=excluded.report_retry_at,report_error=excluded.report_error
  where c.mask & 4=0;
  return jsonb_build_object('menu_rows',menu_rows_count,'offer_scopes',offer_count,'rating_rows',rated,
    'report_rows',reports,'removed',removed,'report_failures',jsonb_array_length(failures));
end;
$$;

-- Run with a top-level CALL as the catalogue operator. The core publication is
-- durable even when the next phase encounters a timeout or database error.
create procedure private.helpeat_common_tick()
language plpgsql as $$
begin
  perform private.helpeat_common_refresh(false,20,'core');
  commit;
  perform pg_catalog.set_config('lock_timeout','3s',true);
  perform private.helpeat_common_refresh(false,20,'reports');
end;
$$;

create function private.helpeat_common_daily_revision()
returns text language sql stable set search_path='' as $$
  select s.daily_revision::text||':'||md5(coalesce((
    select string_agg(c.establishment_id::text,',' order by c.establishment_id)
    from private.helpeat_common_catalog c left join public.establishments e
      on e.id=c.establishment_id and e.active and e.place_id is not distinct from c.place_id
    where c.daily is not null and e.id is null
  ),'')) from private.helpeat_common_publication s where s.enabled and s.reconciled_at is not null;
$$;

create function private.helpeat_common_daily()
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('source','HOME Reviews','version',1,'restaurants',coalesce(jsonb_agg(c.daily order by c.establishment_id),'[]'))
  from private.helpeat_common_catalog c join public.establishments e
    on e.id=c.establishment_id and e.active and e.place_id is not distinct from c.place_id
  where c.daily is not null;
$$;

-- Keep Outing immediately fresh without putting the full legacy builder back
-- on the hot path. The read overlays only pending facets, never acknowledging
-- the queue or changing publication versions.
create function private.helpeat_common_pending_outing(p_language text,p_terms text)
returns json language sql stable set search_path='' as $$
  with dirty as materialized (
    select establishment_id,mask,(establishment_id='00000000-0000-0000-0000-000000000000') global
    from private.helpeat_common_changes where mask & 7 >0
  ), scopes as (
    select coalesce(bit_or(mask) filter(where global),0) mask,
      array(select distinct id from (
        select establishment_id id from dirty where not global and mask & 1 >0
        union all
        select partner.establishment_id from dirty d
        join private.helpeat_menu_cleanup_lots one on one.establishment_id=d.establishment_id
        join private.helpeat_menu_cleanup_lots partner using(batch_id) where not d.global and d.mask & 1 >0
      ) ids) menu,
      array(select establishment_id from dirty where not global and mask & 2 >0) ratings,
      array(select establishment_id from dirty where not global and mask & 4 >0) reports
    from dirty
  ), cores as materialized (
    select c.establishment_id id,c.outing_core core from private.helpeat_common_catalog c,scopes s
    where s.mask & 1=0 and not (c.establishment_id=any(s.menu))
    union all
    select m.establishment_id,m.outing::text from scopes s
    cross join lateral private.helpeat_common_build_menus(case when s.mask & 1 >0 then null else s.menu end,false) m
  ), rating_base as (
    select jsonb_build_object('restaurants',coalesce(jsonb_agg(jsonb_build_object('id',c.id)),'[]')) value
    from cores c,scopes s where s.mask & 2 >0 or c.id=any(s.ratings)
  ), current_ratings as materialized (
    select (v->>'id')::uuid id,v-'id' rating
    from rating_base cross join lateral jsonb_array_elements(private.helpeat_add_review_ratings(value)->'restaurants') v
  ), current_reports as materialized (
    select r.establishment_id id,case when p_language='fr' then r.fr::text else r.vi::text end reports
    from scopes s cross join lateral
      private.helpeat_common_build_reports(case when s.mask & 4 >0 then null else s.reports end) r
  )
  select ('{"dishTerms":'||(select case when mask & 1 >0 then private.helpeat_common_terms()::text else p_terms end from scopes)||
    ',"restaurants":['||coalesce(string_agg(
      left(v.core,-1)||',"reportSheets":'||coalesce(r.reports,
        case when p_language='fr' then coalesce(c.reports_fr,c.reports_vi) else c.reports_vi end,'[]')||','||
        substr(coalesce(n.rating,c.rating,'{"homeScore":null,"homeScoreMax":5,"homeReviewCount":0}')::text,2),
      ',' order by v.id),'')||']}')::json
  from cores v left join private.helpeat_common_catalog c on c.establishment_id=v.id
  left join current_ratings n using(id) left join current_reports r using(id);
$$;

create function private.helpeat_common_pending_or_legacy(p_language text,p_terms text)
returns json language plpgsql stable set search_path='' as $$
begin
  return private.helpeat_common_pending_outing(p_language,p_terms);
exception when others then
  return public.restaurant_light_v12_helpeat_source(p_language)::json;
end;
$$;

create function private.helpeat_common_outing(p_language text)
returns table(catalogue json,revision bigint,projected boolean)
language sql stable set search_path='' as $$
  select case when ready then ('{"dishTerms":'||p.terms||',"restaurants":['||coalesce((
    select string_agg(left(c.outing_core,-1)||',"reportSheets":'||
      case when p_language='fr' then coalesce(c.reports_fr,c.reports_vi) else c.reports_vi end||','||
      substr(c.rating::text,2),',' order by c.establishment_id)
    from private.helpeat_common_catalog c), '')||']}')::json
    when available and not exists(select from private.helpeat_common_changes where report_error is not null)
      then private.helpeat_common_pending_or_legacy(p_language,p.terms)
    else public.restaurant_light_v12_helpeat_source(p_language)::json end,
    case when ready then p.outing_revision end,ready
  from private.helpeat_common_publication p
  cross join lateral(select coalesce(p_language in ('vi','fr'),false) and p.enabled
    and p.reconciled_at is not null and p.reports_reconciled_at is not null and p.terms is not null available) a
  cross join lateral(select available and not exists(select from private.helpeat_common_changes where mask & 7 > 0) ready) s;
$$;

alter table private.helpeat_common_catalog enable row level security;
alter table private.helpeat_common_publication enable row level security;
alter table private.helpeat_common_changes enable row level security;
revoke all on private.helpeat_common_catalog,private.helpeat_common_publication,private.helpeat_common_changes
  from public,anon,authenticated,service_role;
revoke all on sequence private.helpeat_common_change_id from public,anon,authenticated,service_role;
revoke all on function private.helpeat_common_refresh(boolean,integer,text),private.helpeat_common_write_reports(uuid[]),
  private.helpeat_common_daily_revision(),
  private.helpeat_common_daily(),private.helpeat_common_outing(text),private.helpeat_common_pending_outing(text,text),
  private.helpeat_common_pending_or_legacy(text,text)
  from public,anon,authenticated,service_role;
revoke all on procedure private.helpeat_common_tick() from public,anon,authenticated,service_role;

commit;
