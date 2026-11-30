begin;

-- The optional organization is decided by the authenticated Edge adapter.
-- Full Light source records stay inside the server, never in the browser payload.
create function public.restaurant_light_v12_source(p_organization uuid, p_language text)
returns jsonb language sql stable security definer set search_path=''
as $$
  select jsonb_build_object(
    'dishTerms', coalesce((select jsonb_agg(jsonb_build_object('name', n.name, 'aliases', n.aliases) order by n.name)
      from private.dish_names n), '[]'::jsonb),
    'restaurants', coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'name', e.name, 'address', coalesce(g.profile#>>'{identity,address}',e.address),
      'zones', jsonb_build_array(g.profile#>>'{identity,city}',g.profile#>>'{identity,state}',g.profile#>>'{identity,neighborhood}'),
      'point', g.profile#>'{identity,coordinates}', 'hours', g.profile->'hours',
      'contact', g.profile#>>'{contacts,phone}', 'photo', coalesce(e.photo_url,g.profile#>>'{contacts,primary_photo_url}'),
      'placeId', e.place_id, 'type', run.result#>>'{restaurant_type,value}',
      'cuisines', g.profile#>'{categories,cuisines}', 'specialties', g.profile#>'{categories,specialties}',
      'usages', g.profile#>'{categories,usages}', 'categoryLabels', g.profile#>'{categories,raw}',
      'features', g.profile#>'{attributes,facts}', 'capacity', g.profile#>'{attributes,capacity}',
      'dishSpecialty', specialty.name, 'menu', coalesce(menu.items,'[]'::jsonb),
      'score', report.score, 'sheet', report.sheet
    ) order by e.id), '[]'::jsonb)
  )
  from public.establishments e
  left join private.google_place_profiles g on g.establishment_id=e.id and g.organization_id=e.organization_id
    and g.profile#>>'{identity,cid}'=e.google_id and g.profile#>>'{identity,place_id}'=e.place_id
  left join private.menu_dish_ai_targets target on target.establishment_id=e.id and target.scope=private.dish_scope(e.id)
  left join private.menu_dish_ai_runs run on run.id=target.published_id and run.status='succeeded' and run.place_id=e.place_id
  left join private.restaurant_dish_profiles dish_profile on dish_profile.scope=private.dish_scope(e.id)
  left join private.dish_names specialty on specialty.id=dish_profile.specialty_id
    and exists (select 1 from private.restaurant_dishes a where a.scope=dish_profile.scope and a.dish_id=specialty.id and a.enabled)
  left join lateral (
    select jsonb_agg(jsonb_build_object('name', n.name, 'aliases', n.aliases) order by n.name) items
    from private.restaurant_dishes a join private.dish_names n on n.id=a.dish_id
    where a.scope=private.dish_scope(e.id) and a.enabled
  ) menu on true
  left join lateral (
    select s.global_score as score, jsonb_build_object(
      'establishment_id', s.establishment_id, 'organization_id', s.organization_id,
      'language', s.language, 'report_id', s.report_id, 'source_run_id', s.source_run_id,
      'report_generated_at', s.report_generated_at, 'calculation_version', s.calculation_version,
      'stale', s.stale, 'stale_reason', s.stale_reason, 'corpus', s.corpus, 'metadata', s.metadata,
      'report_sections', s.report_sections, 'calculation_text',s.calculation::text,
      'publication', jsonb_build_object(
        'report_id', p.report_id, 'source_run_id', p.source_run_id, 'organization_id', p.organization_id,
        'establishment_id', p.establishment_id, 'language', p.language, 'scope', p.scope,
        'stale', p.stale, 'stale_reason', p.stale_reason, 'generated_at', p.generated_at,
        'derived', p.document->'derived_report', 'evidence_bindings', p.evidence_bindings,
        'source_bindings', (select coalesce(jsonb_agg(jsonb_build_object('id', binding->'id')), '[]'::jsonb)
          from jsonb_array_elements(case when jsonb_typeof(p.source_bindings)='array' then p.source_bindings else '[]'::jsonb end) binding)
      )
    ) sheet
    from public.restaurant_recommendation_sheets s
    join public.current_report_publications p on p.report_id=s.report_id and p.source_run_id=s.source_run_id
      and p.establishment_id=s.establishment_id and p.organization_id=s.organization_id and p.language=s.language
    where s.establishment_id=e.id and s.organization_id=e.organization_id and not s.stale and not p.stale
    order by (s.language=p_language) desc, s.report_generated_at desc nulls last, s.language
    limit 1
  ) report on true
  where e.active and (p_organization is null or p_organization=e.organization_id);
$$;

create table private.restaurant_light_v12_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  search_hash text not null,
  state text not null default 'pending' check (state in ('pending','ok','failed')),
  result jsonb,
  metrics jsonb,
  created_at timestamptz not null default now(),
  unique(user_id,search_hash)
);
create index restaurant_light_v12_runs_age on private.restaurant_light_v12_runs(created_at);
create index restaurant_light_v12_runs_user_age on private.restaurant_light_v12_runs(user_id,created_at desc);
alter table private.restaurant_light_v12_runs enable row level security;
revoke all on private.restaurant_light_v12_runs from public, anon, authenticated, service_role;

create function public.restaurant_light_v12_reserve(p_user uuid,p_hash text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare run private.restaurant_light_v12_runs%rowtype;
begin
  if p_user is null or p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid_search' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('restaurant-light-v12:'||p_user::text,0));
  select * into run from private.restaurant_light_v12_runs where user_id=p_user and search_hash=p_hash;
  if found and run.created_at > statement_timestamp() - interval '12 hours' then
    return jsonb_build_object('state',run.state,'result',run.result,'id',run.id);
  end if;
  if (select count(*) from private.restaurant_light_v12_runs
    where user_id=p_user and created_at > statement_timestamp()-interval '1 hour') >= 12 then
    return '{"state":"limited"}'::jsonb;
  end if;
  insert into private.restaurant_light_v12_runs (user_id,search_hash) values (p_user,p_hash)
  on conflict(user_id,search_hash) do update set id=gen_random_uuid(), state='pending', result=null,
    metrics=null, created_at=statement_timestamp()
  returning * into run;
  return jsonb_build_object('state','reserved','id',run.id);
end;
$$;

create function public.restaurant_light_v12_finish(p_id uuid,p_result jsonb,p_metrics jsonb)
returns boolean language sql security definer set search_path=''
as $$
  with finished as (
    update private.restaurant_light_v12_runs set state=case when p_result is null then 'failed' else 'ok' end,
      result=p_result, metrics=p_metrics where id=p_id and state='pending' returning id
  ) select exists(select 1 from finished);
$$;

create table private.restaurant_light_v12_searches (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default statement_timestamp(),
  search jsonb not null check (jsonb_typeof(search)='object' and octet_length(search::text)<=12000)
);
create index restaurant_light_v12_searches_user_age on private.restaurant_light_v12_searches(user_id,created_at desc);
alter table private.restaurant_light_v12_searches enable row level security;
revoke all on private.restaurant_light_v12_searches from public, anon, authenticated, service_role;

create function public.restaurant_light_v12_log(p_user uuid,p_search jsonb)
returns void language sql security definer set search_path=''
as $$
  insert into private.restaurant_light_v12_searches(user_id,search) values (p_user,p_search);
$$;

revoke all on function public.restaurant_light_v12_source(uuid,text), public.restaurant_light_v12_reserve(uuid,text),
  public.restaurant_light_v12_finish(uuid,jsonb,jsonb), public.restaurant_light_v12_log(uuid,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.restaurant_light_v12_source(uuid,text), public.restaurant_light_v12_reserve(uuid,text),
  public.restaurant_light_v12_finish(uuid,jsonb,jsonb), public.restaurant_light_v12_log(uuid,jsonb) to service_role;

notify pgrst,'reload schema';
commit;
