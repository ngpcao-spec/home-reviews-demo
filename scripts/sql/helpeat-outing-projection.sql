-- Local Light V12 prototype. This file is outside supabase/migrations.
-- The join and publication predicates follow the existing Helpeat source.
begin;

create function private.helpeat_outing_terms()
returns jsonb language sql stable set search_path = '' as $$
  select coalesce((select jsonb_agg(jsonb_build_object('name', n.name, 'aliases', n.aliases) order by n.name)
      from private.dish_names n), '[]'::jsonb);
$$;

create function private.helpeat_outing_build_rows(p_ids uuid[])
returns jsonb language sql stable set search_path = '' set timezone = 'UTC' as $$
  with base(catalogue) as materialized (
      select private.helpeat_menu_cleanup_read(jsonb_build_object(
        'restaurants', coalesce(jsonb_agg(jsonb_build_object(
          'id', e.id, 'name', e.name, 'address', coalesce(g.profile#>>'{identity,address}',e.address),
          'zones', jsonb_build_array(g.profile#>>'{identity,city}',g.profile#>>'{identity,state}',g.profile#>>'{identity,neighborhood}'),
          'point', g.profile#>'{identity,coordinates}', 'hours', g.profile->'hours',
          'contact', g.profile#>>'{contacts,phone}', 'photo', coalesce(e.photo_url,g.profile#>>'{contacts,primary_photo_url}'),
          'placeId', e.place_id, 'type', run.result#>>'{restaurant_type,value}',
          'cuisines', g.profile#>'{categories,cuisines}', 'specialties', g.profile#>'{categories,specialties}',
          'usages', g.profile#>'{categories,usages}', 'categoryLabels', g.profile#>'{categories,raw}',
          'features', g.profile#>'{attributes,facts}', 'capacity', g.profile#>'{attributes,capacity}',
          'dishSpecialty', specialty.name, 'menu', coalesce(menu.items,'[]'::jsonb)
        ) || case when run.contract='menu-dish-ai-v14' then private.menu_v14_outing(target.scope) else '{}'::jsonb end order by e.id), '[]'::jsonb)
      ),'outing')
      from public.establishments e
      left join private.google_place_profiles g on g.establishment_id=e.id and g.organization_id=e.organization_id
        and g.profile#>>'{identity,cid}'=e.google_id and g.profile#>>'{identity,place_id}'=e.place_id
      left join private.menu_dish_ai_targets target on target.establishment_id=e.id and target.scope=private.dish_scope(e.id)
      left join private.menu_dish_ai_runs run on run.id=target.published_id and run.status='succeeded' and run.place_id=e.place_id
      left join private.restaurant_dish_profiles dish_profile on dish_profile.scope=private.dish_scope(e.id)
      left join private.dish_names specialty on specialty.id=dish_profile.specialty_id
        and (
        exists (select 1 from private.restaurant_dishes a where a.scope=dish_profile.scope and a.dish_id=specialty.id and a.enabled)
        or (run.contract='menu-dish-ai-v14'
          and exists (select 1 from private.menu_v14_published_offers(target.scope) o
            where private.dish_key(o.offer#>>'{variantOf,name}')=specialty.key)
          and not exists (select 1 from private.restaurant_dishes a where a.scope=dish_profile.scope
            and a.dish_id=specialty.id and a.origin='manual' and not a.enabled))
      )
      left join lateral (
        select jsonb_agg(jsonb_build_object('name', n.name, 'aliases', n.aliases) order by n.name) items
        from private.restaurant_dishes a join private.dish_names n on n.id=a.dish_id
        where a.scope=private.dish_scope(e.id) and a.enabled
      ) menu on true
      where e.active and (p_ids is null or e.id=any(p_ids))
  )
  select private.helpeat_add_review_ratings(jsonb_build_object('restaurants',coalesce(
    jsonb_agg(venue.value || jsonb_build_object('reportSheets',coalesce(reports.items,'[]'::jsonb)) order by venue.ordinality)
    ,'[]'::jsonb)))->'restaurants'
  from base cross join lateral jsonb_array_elements(base.catalogue->'restaurants')
    with ordinality as venue(value,ordinality)
  join public.establishments e on e.id=(venue.value->>'id')::uuid
    left join lateral (
      select jsonb_agg(jsonb_build_object('score',s.global_score,'sheet',jsonb_build_object(
        'establishment_id',s.establishment_id,'organization_id',s.organization_id,
        'language',s.language,'report_id',s.report_id,'source_run_id',s.source_run_id,
        'report_generated_at',s.report_generated_at,'calculation_version',s.calculation_version,
        'stale',s.stale,'stale_reason',s.stale_reason,'corpus',s.corpus,'metadata',s.metadata,
        'report_sections',s.report_sections,'calculation_text',s.calculation::text,
        'publication',jsonb_build_object(
          'report_id',p.report_id,'source_run_id',p.source_run_id,'organization_id',p.organization_id,
          'establishment_id',p.establishment_id,'language',p.language,'scope',p.scope,
          'stale',p.stale,'stale_reason',p.stale_reason,'generated_at',p.generated_at,
          'derived',p.document->'derived_report','evidence_bindings',p.evidence_bindings,
          'source_bindings',(select coalesce(jsonb_agg(jsonb_build_object('id',binding->'id')),'[]'::jsonb)
            from jsonb_array_elements(case when jsonb_typeof(p.source_bindings)='array'
              then p.source_bindings else '[]'::jsonb end) binding)
        )
      )) order by s.report_generated_at desc nulls last,(s.language='vi') desc,s.language,s.report_id) as items
      from public.restaurant_recommendation_sheets s
      join public.current_report_publications p on p.report_id=s.report_id and p.source_run_id=s.source_run_id
        and p.establishment_id=s.establishment_id and p.organization_id=s.organization_id and p.language=s.language
        and p.generated_at=s.report_generated_at
      where s.establishment_id=e.id and s.organization_id=e.organization_id
        and (not s.stale or s.stale_reason='CORPUS_CHANGED')
        and (not p.stale or p.stale_reason='CORPUS_CHANGED')
    ) reports on true;
$$;

create function private.helpeat_outing_french(p_venue jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_set(p_venue,'{reportSheets}',coalesce((
    select jsonb_agg(sheet order by (sheet#>>'{sheet,report_generated_at}')::timestamptz desc nulls last,
      (sheet#>>'{sheet,language}'='fr') desc,sheet#>>'{sheet,language}',sheet#>>'{sheet,report_id}')
    from jsonb_array_elements(p_venue->'reportSheets') sheet
  ),'[]'::jsonb));
$$;

create table private.helpeat_outing_rows (
  establishment_id uuid primary key,
  vi text not null,
  fr text
);
create table private.helpeat_outing_state (
  singleton boolean primary key default true check (singleton),
  revision bigint not null default 0,
  terms text,
  refresh_enabled boolean not null default true,
  reconciled_at timestamptz
);
insert into private.helpeat_outing_state default values;
create sequence private.helpeat_outing_change_id;
create table private.helpeat_outing_changes (
  establishment_id uuid primary key,
  change_id bigint not null default nextval('private.helpeat_outing_change_id')
);

create function private.helpeat_outing_refresh(p_full boolean default false, p_batch integer default 20)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  all_ids constant uuid := '00000000-0000-0000-0000-000000000000';
  taken jsonb;
  rebuild boolean;
  affected uuid[];
  source_rows jsonb;
  current_terms text;
  state private.helpeat_outing_state;
  changed integer;
  removed integer;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('helpeat-outing-projection',0)) then return 0; end if;
  select * into state from private.helpeat_outing_state;
  if not state.refresh_enabled then return 0; end if;
  current_terms := state.terms;
  select p_full or current_terms is null or state.reconciled_at is null
    or state.reconciled_at <= statement_timestamp() - interval '6 hours' or exists(
    select from private.helpeat_outing_changes where establishment_id=all_ids
  ) into rebuild;
  select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) into taken
  from (select * from private.helpeat_outing_changes order by change_id
    limit case when rebuild then null else greatest(1,least(100,p_batch)) end) q;
  if rebuild then
    source_rows := private.helpeat_outing_build_rows(null);
    current_terms := private.helpeat_outing_terms()::text;
  else
    -- Both establishments in a cleanup batch may change eligibility together.
    select array_agg(distinct id) into affected from (
      select q.establishment_id as id from jsonb_to_recordset(taken) q(establishment_id uuid)
      union all
      select partner.establishment_id from jsonb_to_recordset(taken) q(establishment_id uuid)
        join private.helpeat_menu_cleanup_lots l using(establishment_id)
        join private.helpeat_menu_cleanup_lots partner on partner.batch_id=l.batch_id
    ) ids;
    if affected is null then return 0; end if;
    source_rows := private.helpeat_outing_build_rows(affected);
  end if;

  insert into private.helpeat_outing_rows as existing(establishment_id,vi,fr)
  select (venue->>'id')::uuid,venue::text,nullif(private.helpeat_outing_french(venue),venue)::text
  from jsonb_array_elements(source_rows) venue
  on conflict(establishment_id) do update set vi=excluded.vi, fr=excluded.fr
    where (existing.vi,existing.fr) is distinct from (excluded.vi,excluded.fr);
  get diagnostics changed = row_count;
  delete from private.helpeat_outing_rows stored
  where (rebuild or stored.establishment_id=any(affected))
    and not exists(select from jsonb_array_elements(source_rows) venue
      where (venue->>'id')::uuid=stored.establishment_id);
  get diagnostics removed = row_count;

  update private.helpeat_outing_state
  set terms=current_terms,
    revision=revision+case when terms is distinct from current_terms or changed+removed>0 then 1 else 0 end,
    reconciled_at=case when rebuild then statement_timestamp() else reconciled_at end
  where rebuild or changed+removed>0;
  -- A source mutation accepted while the build ran gets a new token and
  -- remains queued for the next pass. The reader falls back until caught up.
  delete from private.helpeat_outing_changes q using
    jsonb_to_recordset(taken) t(establishment_id uuid,change_id bigint)
    where (q.establishment_id,q.change_id)=(t.establishment_id,t.change_id);
  return changed+removed;
end;
$$;

create function private.helpeat_outing_set_refresh_enabled(p_enabled boolean)
returns void language plpgsql set search_path = '' as $$
begin
  -- Complete the active refresh before acknowledging rollback. Once disabled,
  -- even a scheduled or manually forced refresh cannot publish content.
  perform pg_advisory_xact_lock(hashtextextended('helpeat-outing-projection',0));
  update private.helpeat_outing_state
  set refresh_enabled=p_enabled,reconciled_at=null
  where refresh_enabled is distinct from p_enabled;
end;
$$;

create function public.restaurant_light_v12_test_projected_source(p_language text)
returns table(catalogue json, revision bigint, projected boolean)
language sql stable security definer set search_path = '' as $$
  select case when ready then
    ('{"dishTerms":'||s.terms||',"restaurants":['||coalesce((
      select string_agg(case when p_language='fr' then coalesce(r.fr,r.vi) else r.vi end,
        ',' order by r.establishment_id) from private.helpeat_outing_rows r
    ),'')||']}')::json
    else public.restaurant_light_v12_helpeat_source(p_language)::json end,
    case when ready then s.revision end,
    ready
  from private.helpeat_outing_state s
  cross join lateral (select coalesce(p_language in ('vi','fr'),false) and s.refresh_enabled
    and s.reconciled_at is not null and s.terms is not null
    and not exists(select from private.helpeat_outing_changes) as ready) status;
$$;

create function private.helpeat_outing_enqueue()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  changed text;
  affected text;
begin
  changed := case tg_op when 'TRUNCATE' then 'select 1'
    when 'INSERT' then 'select * from new_rows'
    when 'DELETE' then 'select * from old_rows'
    else 'select * from old_rows union all select * from new_rows' end;
  if tg_argv[0]='review' and tg_op='UPDATE' then
    changed := 'select v.establishment_id from old_rows o full join new_rows n using(id)
      cross join lateral (values (o.establishment_id),(n.establishment_id)) v(establishment_id)
      where (o.establishment_id,o.organization_id,o.rating) is distinct from
        (n.establishment_id,n.organization_id,n.rating)';
  end if;
  affected := case tg_argv[0]
    when 'establishment' then 'select id from changed'
    when 'run' then 'select t.establishment_id from private.menu_dish_ai_targets t join changed c on c.id=t.published_id'
    when 'scope' then 'select t.establishment_id from private.menu_dish_ai_targets t join changed c using(scope)
      union all select e.id from public.establishments e join changed c on c.scope=''establishment:''||e.id::text
      union all select l.establishment_id from private.shared_restaurant_establishments l join changed c
        on c.scope=''shared:''||l.restaurant_id::text'
    when 'receipt' then 'select t.establishment_id from private.menu_dish_ai_targets t join changed c
      on (t.establishment_id,t.published_source_run)=(c.establishment_id,c.run_id) where c.status=''completed'''
    when 'all' then 'select ''00000000-0000-0000-0000-000000000000''::uuid from changed limit 1'
    else 'select establishment_id from changed' end;
  execute format('with changed as (%s), affected(id) as (%s)
    insert into private.helpeat_outing_changes(establishment_id)
    select distinct id from affected where id is not null order by id
    on conflict(establishment_id) do update set change_id=excluded.change_id',changed,affected);
  return null;
end;
$$;

do $$
declare
  source record;
  op text;
begin
  for source in select * from (values
    ('public.establishments','establishment'),
    ('public.reviews','review'),
    ('private.google_place_profiles','venue'),
    ('private.menu_dish_ai_targets','venue'),
    ('private.menu_dish_ai_runs','run'),
    ('private.restaurant_dish_profiles','scope'),
    ('private.restaurant_dishes','scope'),
    ('private.dish_menu_evidence','scope'),
    ('private.menu_v14_variant_reviews','scope'),
    ('public.rainminer_menu_jobs','receipt'),
    ('public.restaurant_recommendation_sheets','venue'),
    ('public.current_report_publications','venue'),
    ('private.dish_names','all'),
    ('private.helpeat_menu_cleanup_lots','all'),
    ('private.helpeat_menu_cleanup_batches','all'),
    ('private.menu_dish_ai_settings','all'),
    ('private.shared_restaurant_establishments','all'),
    ('private.shared_restaurant_subscriptions','all'),
    ('private.shared_restaurant_pilot_places','all'),
    ('private.shared_restaurant_runtime','all')
  ) as sources(relation,kind) loop
    foreach op in array array['INSERT','UPDATE','DELETE'] loop
      execute format('create trigger %I after %s on %s referencing %s for each statement
        execute function private.helpeat_outing_enqueue(%L)',
        'helpeat_outing_'||lower(op),op,source.relation,
        case op when 'INSERT' then 'new table as new_rows' when 'DELETE' then 'old table as old_rows'
          else 'old table as old_rows new table as new_rows' end,source.kind);
    end loop;
    execute format('create trigger helpeat_outing_truncate after truncate on %s for each statement
      execute function private.helpeat_outing_enqueue(''all'')',source.relation);
  end loop;
end;
$$;

alter table private.helpeat_outing_rows enable row level security;
alter table private.helpeat_outing_state enable row level security;
alter table private.helpeat_outing_changes enable row level security;
revoke all on table private.helpeat_outing_rows,private.helpeat_outing_state,private.helpeat_outing_changes
  from public,anon,authenticated,service_role;
revoke all on sequence private.helpeat_outing_change_id from public,anon,authenticated,service_role;
revoke all on function private.helpeat_outing_terms(),private.helpeat_outing_build_rows(uuid[]),
  private.helpeat_outing_french(jsonb),private.helpeat_outing_refresh(boolean,integer),private.helpeat_outing_enqueue(),
  private.helpeat_outing_set_refresh_enabled(boolean)
  from public,anon,authenticated,service_role;
revoke all on function public.restaurant_light_v12_test_projected_source(text) from public,anon,authenticated,service_role;
grant execute on function public.restaurant_light_v12_test_projected_source(text) to service_role;

commit;
