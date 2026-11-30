begin;

-- Apply after Helpeat's 20261130004606 migration on the shared project.
create table private.home_reviews_admin_actions (
  id bigint generated always as identity primary key,
  actor uuid references auth.users(id) on delete set null,
  establishment_id uuid references public.establishments(id) on delete set null,
  operation text not null check (operation in ('collect_menu','cancel_collection','prepare_classification')),
  outcome text not null,
  occurred_at timestamptz not null default statement_timestamp()
);
alter table private.home_reviews_admin_actions enable row level security;
revoke all on private.home_reviews_admin_actions from public, anon, authenticated, service_role;

create function private.home_reviews_admin_saved_menu(p_establishment uuid)
returns table (id text, collected_at timestamptz, lines integer)
language sql stable set search_path = ''
as $$
  select m.id,m.collected_at,jsonb_array_length(m.raw)
  from (
    select coalesce(j.run_id,j.reused_run_id) as id,coalesce(j.retrieved_at,j.created_at) as collected_at,j.raw
    from public.establishments e
    join public.rainminer_menu_jobs j on j.place_id=e.place_id and j.status='completed'
    where e.id=p_establishment and (j.establishment_id=e.id or exists (
      select 1 from private.rainminer_menu_requests r where r.job_id=j.id
        and r.establishment_id=e.id and r.place_id=e.place_id))
    union all
    select v.run_id,v.collected_at,v.raw from private.shared_restaurant_menu_versions v
    where v.restaurant_id=public.shared_restaurant_for_establishment(p_establishment)
  ) m
  where m.id is not null and jsonb_typeof(m.raw)='array'
  order by m.collected_at desc,m.id limit 1
$$;
revoke all on function private.home_reviews_admin_saved_menu(uuid) from public, anon, authenticated, service_role;

-- Give an explicit classification request a bound saved menu, while retaining
-- the cutover barrier for the automatic trigger and reuse paths.
do $migration$
declare
  definition text := pg_get_functiondef('private.refresh_restaurant_dishes(uuid)'::regprocedure);
  signature constant text := 'FUNCTION private.refresh_restaurant_dishes(p_establishment uuid)';
  menu_check constant text := ' if saved.run_id is null and (e.initialized_at';
  historical_gate constant text := '   if id_out is null and saved.run_id is not null and (saved.collected_at<cfg.enabled_since';
begin
  if strpos(definition, signature)=0 or strpos(definition, menu_check)=0 or strpos(definition, historical_gate)=0 then
    raise exception 'ADMIN_CLASSIFICATION_ROUTING_CHANGED';
  end if;
  definition := replace(definition,signature,
    'FUNCTION private.refresh_restaurant_dishes_for_menu(p_establishment uuid, p_expected_run text)');
  definition := replace(definition,menu_check,
    ' if p_expected_run is not null and saved.run_id is distinct from p_expected_run then return; end if;' || chr(10) || menu_check);
  execute replace(definition,historical_gate,
    replace(historical_gate,'if id_out','if p_expected_run is null and id_out'));
end;
$migration$;
revoke all on function private.refresh_restaurant_dishes_for_menu(uuid,text) from public, anon, authenticated, service_role;

create or replace function private.refresh_restaurant_dishes(p_establishment uuid)
returns void language sql security definer set search_path = ''
as $$ select private.refresh_restaurant_dishes_for_menu(p_establishment,null) $$;

-- Cancelling an unclaimed queue entry must not be treated as a remotely
-- failed extraction by the name-only classification trigger.
drop trigger capture_missing_menu_dishes on public.rainminer_menu_jobs;
create trigger capture_missing_menu_dishes after update of status on public.rainminer_menu_jobs
 for each row when(new.status='failed' and old.status is distinct from 'failed'
   and new.error_code is distinct from 'MENU_CANCELLED_BY_ADMIN')
 execute function private.capture_menu_dishes();

create function private.home_reviews_admin_snapshot(p_view text, p_search text, p_offset integer, p_missing boolean)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare answer jsonb;
begin
  if not private.home_reviews_is_platform_admin() then raise exception 'ADMIN_REQUIRED' using errcode='42501'; end if;
  if p_view is null or p_view not in ('overview','restaurants','jobs')
    or length(p_search)>160 or coalesce(p_offset,-1) not between 0 and 100000 then
    raise exception 'ADMIN_INVALID_FILTER' using errcode='22023';
  end if;

  if p_view='overview' then
    with menus as (
      select e.id,m.lines from public.establishments e
      left join lateral private.home_reviews_admin_saved_menu(e.id) m on true where e.active
    ), month_start as (
      select date_trunc('month', statement_timestamp() at time zone 'Asia/Ho_Chi_Minh')
        at time zone 'Asia/Ho_Chi_Minh' as since
    ), receipts as (
      select j.actual_cost_usd,j.provider_start_attempted_at,j.run_id
      from public.rainminer_menu_jobs j,month_start m
      where coalesce(j.finished_at,j.retrieved_at,j.provider_start_attempted_at)>=m.since
    ), states as (
      select status from public.rainminer_menu_jobs
      union all select status from private.menu_dish_ai_runs
    )
    select jsonb_build_object(
      'active',(select count(*) from menus),
      'missing',(select count(*) from menus where coalesce(lines,0)=0),
      'queued',(select count(*) from states where status='queued'),
      'running',(select count(*) from states where status in ('starting','running')),
      'uncertain',(select count(*) from states where status='unknown'),
      'failures',(select count(*) from public.rainminer_menu_jobs j,month_start m
         where j.status='failed' and j.error_code is distinct from 'MENU_CANCELLED_BY_ADMIN' and j.updated_at>=m.since)
        +(select count(*) from private.menu_dish_ai_runs a,month_start m where a.status='failed' and a.finished_at>=m.since),
      'rainminerUsd',(select sum(actual_cost_usd) from receipts),
      'unpricedCollections',(select count(*) from receipts where actual_cost_usd is null and (provider_start_attempted_at is not null or run_id is not null)),
      'classificationsWithUsage',(select count(*) from private.menu_dish_ai_runs a,month_start m
        where a.finished_at>=m.since and a.usage is not null),
      'classificationsWithoutPrice',(select count(*) from private.menu_dish_ai_runs a,month_start m
        where a.finished_at>=m.since and (a.lease_id is not null or a.usage is not null))
    ) into answer;
    return answer;
  end if;

  if p_view='restaurants' then
    with venues as materialized (
      select e.id,e.name,e.address,e.rating,e.total_reviews,e.place_id,
        m.id as menu_id,m.collected_at as menu_date,m.lines as menu_lines,
        coalesce(t.admission_error, a.error_code) as classification_error,
        case when t.admission_error is not null then 'failed' else a.status end as classification_status,
        a.contract, pub.result#>>'{restaurant_type,value}' as restaurant_type,
        pub.result#>>'{menu_profile,value}' as menu_profile,
        n.name as saved_specialty, dp.specialty_origin,
        exists (select 1 from public.organization_members om
          where om.organization_id = e.organization_id and om.user_id = auth.uid()) as has_details
      from public.establishments e
      left join lateral private.home_reviews_admin_saved_menu(e.id) m on true
      left join private.menu_dish_ai_targets t on t.scope=private.dish_scope(e.id)
      left join private.menu_dish_ai_runs a on a.id=t.run_id
      left join private.menu_dish_ai_runs pub on pub.id=t.published_id and pub.status='succeeded' and pub.place_id=e.place_id
      left join private.restaurant_dish_profiles dp on dp.scope=private.dish_scope(e.id)
      left join private.dish_names n on n.id=dp.specialty_id
      where e.active and (coalesce(btrim(p_search),'')='' or
        strpos(private.dish_key(concat_ws(' ',e.name,e.address)),private.dish_key(p_search))>0)
        and (not p_missing or coalesce(m.lines,0)=0)
    ), catalog as materialized (
      select p->>'id' as id,p from jsonb_array_elements(private.helpeat_read_catalog()->'restaurants') p
    ), page as (
      select v.*, c.p->>'zone' as zone,
        coalesce(c.p->>'specialty',c.p#>>'{nameSpecialty,name}',v.saved_specialty) as specialty,
        coalesce(c.p->>'specialtySource',c.p#>>'{nameSpecialty,source}',
          case when v.saved_specialty is not null then case v.specialty_origin when 'manual' then 'manual' else 'menu' end end) as specialty_source,
        case when c.p is not null then case when coalesce(c.p->>'zone','')='' then 'no_zone' else 'eligible' end
          when v.place_id is null then 'no_place'
          when v.restaurant_type='family_dining' then 'family_dining'
          when v.restaurant_type is null or v.restaurant_type<>'street_food' then 'no_street_food'
          else 'no_eligible_dish' end as eligibility,
        coalesce((select enabled from private.menu_dish_ai_settings where singleton),false) as classification_enabled,
        case when coalesce(v.place_id,'') !~ '^ChIJ[A-Za-z0-9_-]+$' then 'MENU_PLACE_ID_REQUIRED'
          when exists(select 1 from public.rainminer_menu_jobs job where job.place_id=v.place_id
            and job.status in ('queued','starting','running','unknown')) then 'collection_active'
          else private.rainminer_launch_block(false) end as collection_block
      from venues v left join catalog c on c.id=v.id::text
      order by v.name,v.id limit 50 offset p_offset
    )
    select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page)-'place_id'-'saved_specialty'-'specialty_origin' order by name,id) from page),'[]'),
      'total',(select count(*) from venues)) into answer;
    return answer;
  end if;

  with jobs as (
    select j.id::text,'collection' as kind,j.establishment_id,e.name,j.status,j.error_code,j.created_at,j.finished_at,j.actual_cost_usd,
      j.status='queued' and j.provider_start_attempted_at is null and j.run_id is null
      and j.run_receipt is null and j.lease_until is null and e.active
      and not exists (select 1 from private.rainminer_menu_requests r where r.job_id=j.id
        and r.establishment_id is distinct from j.establishment_id) as can_cancel,
      coalesce(j.establishment_id is not null,false) as linked, null::text as contract
    from public.rainminer_menu_jobs j left join public.establishments e on e.id=j.establishment_id
    union all
    select a.id::text,'classification',e.id,e.name,a.status,a.error_code,a.created_at,a.finished_at,null,false,
      e.id is not null,a.contract
    from private.menu_dish_ai_runs a
    left join lateral (
      select est.id,est.name from private.menu_dish_ai_targets t
      join public.establishments est on est.id=t.establishment_id
      where t.run_id=a.id
      order by est.active desc,est.id limit 1
    ) e on true
    union all
    select x.id::text,'action',e.id,e.name,x.outcome,x.operation,x.occurred_at,x.occurred_at,null,false,
      e.id is not null,null
    from private.home_reviews_admin_actions x left join public.establishments e on e.id=x.establishment_id
  ), filtered as materialized (
    select * from jobs where coalesce(btrim(p_search),'')='' or strpos(private.dish_key(coalesce(name,'')),private.dish_key(p_search))>0
  ), page as (
    select * from filtered order by (status in ('queued','starting','running','unknown')) desc,created_at desc,kind,id
    limit 50 offset p_offset
  )
  select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(page)
    order by (status in ('queued','starting','running','unknown')) desc,created_at desc,kind,id) from page),'[]'),
    'total',(select count(*) from filtered)) into answer;
  return answer;
end;
$$;

create function public.home_reviews_admin_snapshot(
  p_view text, p_search text default '', p_offset integer default 0, p_missing boolean default false
) returns jsonb language sql stable set search_path = ''
as $$ select private.home_reviews_admin_snapshot(p_view,p_search,p_offset,p_missing) $$;

create function private.home_reviews_admin_menu_action(p_establishment uuid, p_action text, p_reference text, p_confirm_paid boolean)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  changed uuid;
  current_menu record;
  v_request_id uuid;
  classification text;
  outcome text;
begin
  if not private.home_reviews_is_platform_admin() then raise exception 'ADMIN_REQUIRED' using errcode='42501'; end if;
  if p_establishment is null or not exists (select 1 from public.establishments where id=p_establishment and active)
    or p_reference is null or char_length(p_reference)>200 then
    raise exception 'ADMIN_INVALID_RESTAURANT' using errcode='22023';
  end if;

  if p_action='collect_menu' then
    if p_confirm_paid is distinct from true then raise exception 'MENU_PAID_CONFIRMATION_REQUIRED' using errcode='22023'; end if;
    v_request_id := p_reference::uuid;
    perform pg_advisory_xact_lock(75302143);
    select r.job_id into changed from private.rainminer_menu_requests r
      where r.establishment_id=p_establishment and r.request_id=v_request_id;
    if changed is null then
      outcome := private.rainminer_launch_block(false);
      if outcome is null then
        select e.id into changed from public.establishments e where e.id=p_establishment and e.active
          and e.place_id ~ '^ChIJ[A-Za-z0-9_-]+$';
        if changed is null then outcome := 'MENU_PLACE_ID_REQUIRED';
        else changed := private.enqueue_rainminer_target(p_establishment,v_request_id,false);
        end if;
      end if;
    end if;
    outcome := coalesce(outcome,'collection_requested');
  elsif p_action='cancel_collection' then
    -- This is the application queue only. Do not touch shared requests or
    -- a job already claimed by the provider worker.
    perform pg_advisory_xact_lock(75302143);
    update public.rainminer_menu_jobs j
    set status='failed',error_code='MENU_CANCELLED_BY_ADMIN',finished_at=statement_timestamp(),updated_at=statement_timestamp()
    where j.id::text=p_reference and j.establishment_id=p_establishment and j.status='queued'
      and j.provider_start_attempted_at is null and j.run_id is null
      and j.run_receipt is null and j.lease_until is null
      and not exists (select 1 from private.rainminer_menu_requests r where r.job_id=j.id
        and r.establishment_id is distinct from j.establishment_id)
    returning j.id into changed;
    outcome := case when changed is null then 'unchanged' else 'cancelled' end;
  elsif p_action='prepare_classification' then
    perform pg_advisory_xact_lock(73116901);
    select * into current_menu from private.home_reviews_admin_saved_menu(p_establishment);
    if current_menu.id is distinct from p_reference or coalesce(current_menu.lines,0)=0 then
      outcome := 'stale_menu';
    elsif not exists (select 1 from private.menu_dish_ai_settings where singleton and enabled) then
      outcome := 'classification_disabled';
    else
      perform private.refresh_restaurant_dishes_for_menu(p_establishment,p_reference);
      select case when t.admission_error is not null then 'failed' else a.status end into classification
      from private.menu_dish_ai_targets t left join private.menu_dish_ai_runs a on a.id=t.run_id
      where t.scope=private.dish_scope(p_establishment) and t.source_run=current_menu.id;
      outcome := coalesce(classification,'unchanged');
    end if;
  else
    raise exception 'ADMIN_INVALID_ACTION' using errcode='22023';
  end if;

  insert into private.home_reviews_admin_actions(actor,establishment_id,operation,outcome)
  values (auth.uid(),p_establishment,p_action,outcome);
  return outcome;
end;
$$;

create function public.home_reviews_admin_menu_action(p_establishment uuid, p_action text, p_reference text, p_confirm_paid boolean default false)
returns text language sql set search_path = ''
as $$ select private.home_reviews_admin_menu_action(p_establishment,p_action,p_reference,p_confirm_paid) $$;

revoke all on function private.home_reviews_admin_snapshot(text,text,integer,boolean),
  public.home_reviews_admin_snapshot(text,text,integer,boolean),
  private.home_reviews_admin_menu_action(uuid,text,text,boolean),public.home_reviews_admin_menu_action(uuid,text,text,boolean)
  from public,anon,authenticated,service_role;
grant execute on function private.home_reviews_admin_snapshot(text,text,integer,boolean),
  public.home_reviews_admin_snapshot(text,text,integer,boolean),
  private.home_reviews_admin_menu_action(uuid,text,text,boolean),public.home_reviews_admin_menu_action(uuid,text,text,boolean) to authenticated;

notify pgrst, 'reload schema';
commit;
