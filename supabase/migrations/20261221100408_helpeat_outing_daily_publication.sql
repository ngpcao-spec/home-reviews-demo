-- Independent, opt-in publication for Helpeat public outings. No existing
-- catalogue relations, jobs or functions are altered by this migration.
begin;

create table private.helpeat_outing_daily_builds (
  id uuid primary key default gen_random_uuid(),
  service_day date unique not null,
  lease uuid not null default gen_random_uuid(),
  lease_until timestamptz not null,
  captured_at timestamptz,
  revision bigint,
  basis text,
  checkout text check (checkout = 'outing-e-index-1:menu-v14-d-3:menu-v14-e-2'),
  capture jsonb,
  ready_at timestamptz,
  published_at timestamptz,
  superseded_at timestamptz
);

create table private.helpeat_outing_daily_locales (
  publication uuid not null references private.helpeat_outing_daily_builds on delete cascade,
  language text not null check (language in ('vi','fr')),
  search_index jsonb not null,
  primary key(publication,language)
);

create table private.helpeat_outing_daily_parts (
  publication uuid not null references private.helpeat_outing_daily_builds on delete cascade,
  part integer not null,
  input jsonb not null,
  lease uuid,
  lease_until timestamptz,
  attempts integer not null default 0,
  vi jsonb,
  fr jsonb,
  labels jsonb,
  primary key(publication,part)
);

create table private.helpeat_outing_daily_venues (
  publication uuid not null references private.helpeat_outing_daily_builds on delete cascade,
  venue uuid not null,
  organization uuid not null,
  place_id text,
  scope text not null,
  dishes uuid[] not null,
  dish_labels jsonb not null,
  detail jsonb not null,
  reports_fr jsonb not null,
  primary key(publication,venue)
);

create table private.helpeat_outing_daily_active (
  singleton boolean primary key default true check (singleton),
  publication uuid not null references private.helpeat_outing_daily_builds
);

-- Outing-specific access withdrawals, including establishments that remain
-- active for another product. Clearing a withdrawal is an explicit operation.
create table private.helpeat_outing_daily_withdrawn (
  venue uuid primary key
);

alter table private.helpeat_outing_daily_builds enable row level security;
alter table private.helpeat_outing_daily_locales enable row level security;
alter table private.helpeat_outing_daily_parts enable row level security;
alter table private.helpeat_outing_daily_venues enable row level security;
alter table private.helpeat_outing_daily_active enable row level security;
alter table private.helpeat_outing_daily_withdrawn enable row level security;
revoke all on private.helpeat_outing_daily_builds, private.helpeat_outing_daily_locales,
  private.helpeat_outing_daily_parts, private.helpeat_outing_daily_venues, private.helpeat_outing_daily_active,
  private.helpeat_outing_daily_withdrawn from public,anon,authenticated,service_role;

create function private.helpeat_outing_daily_midnight(p_day date)
returns timestamptz language sql immutable set search_path = ''
as $$ select p_day::timestamp at time zone 'Asia/Ho_Chi_Minh' $$;

create function public.helpeat_outing_daily_claim()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  now_at timestamptz := statement_timestamp();
  next_day date := (now_at at time zone 'Asia/Ho_Chi_Minh')::date + 1;
  midnight timestamptz := private.helpeat_outing_daily_midnight(next_day);
  build private.helpeat_outing_daily_builds;
begin
  if now_at < midnight-interval '14 minutes' or now_at >= midnight-interval '13 minutes' then return null; end if;
  insert into private.helpeat_outing_daily_builds(service_day,lease_until) values (next_day,now_at+interval '2 minutes')
  on conflict (service_day) do nothing returning * into build;
  if build.id is null then return null; end if;
  return jsonb_build_object('id',build.id,'lease',build.lease);
end;
$$;

create function private.helpeat_outing_daily_capture_at(
  p_daily_build uuid,p_daily_lease uuid,p_algorithm text,p_cutoff timestamptz
) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  build private.helpeat_outing_daily_builds;
  base record;
  bindings jsonb;
begin
  select * into build from private.helpeat_outing_daily_builds
  where id=p_daily_build and lease=p_daily_lease and capture is null and ready_at is null and lease_until>p_cutoff;
  if not found then return null; end if;
  if p_cutoff < private.helpeat_outing_daily_midnight(build.service_day)-interval '14 minutes'
    or p_cutoff >= private.helpeat_outing_daily_midnight(build.service_day)-interval '13 minutes'
    or current_setting('transaction_isolation') not in ('repeatable read','serializable')
    or current_setting('transaction_read_only') <> 'on'
    or not exists(select from private.helpeat_common_rollout where outing_active)
    or not exists(select from private.helpeat_common_publication where enabled and terms is not null
      and reconciled_at is not null and reports_reconciled_at is not null)
    or exists(select from private.helpeat_common_changes where mask & 7 > 0 or report_error is not null)
  then return null; end if;

  select * into strict base from public.helpeat_outing_d_catalog('vi',p_algorithm);
  if base.source <> 'projected' or base.revision is null or json_array_length(base.catalogue->'restaurants')=0
  then return null; end if;

  select jsonb_object_agg(c.establishment_id,jsonb_build_object(
    'organization',e.organization_id,'placeId',e.place_id,'scope',s.scope,
    'reportsFr',coalesce(c.reports_fr,c.reports_vi,'[]')::jsonb,
    'dishes',coalesce(d.ids,'{}'::uuid[]))) into bindings
  from private.helpeat_common_catalog c
  join public.establishments e on e.id=c.establishment_id and e.active
  cross join lateral (select private.dish_scope(e.id) scope offset 0) s
  cross join lateral (
    select array_agg(a.dish_id order by a.dish_id) as ids
    from private.restaurant_dishes a where a.scope=s.scope and a.enabled
  ) d
  where s.scope is not null;
  if bindings is null or exists(
    select from json_array_elements(base.catalogue->'restaurants') v where not (bindings ? (v->>'id'))
  ) then return null; end if;

  return jsonb_build_object('catalogue',base.catalogue,'revision',base.revision,'basis',base.basis,
    'culinary',base.culinary,'evidence',base.evidence,'bindings',bindings,'capturedAt',p_cutoff);
end;
$$;

-- The same RPC path preserves the existing shared-pilot read-only lock rule.
-- The STABLE PostgREST call reads both languages from one database snapshot.
create function public.helpeat_outing_d_catalog(p_daily_build uuid,p_daily_lease uuid,p_algorithm text)
returns jsonb language plpgsql stable security definer set search_path = ''
set default_transaction_isolation = 'repeatable read' as $$
begin
  return private.helpeat_outing_daily_capture_at(p_daily_build,p_daily_lease,p_algorithm,statement_timestamp());
end;
$$;

create function public.helpeat_outing_daily_store(p_id uuid,p_lease uuid,p_capture jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update private.helpeat_outing_daily_builds
  set capture=p_capture, captured_at=(p_capture->>'capturedAt')::timestamptz,
    revision=(p_capture->>'revision')::bigint, basis=p_capture->>'basis'
  where id=p_id and lease=p_lease and lease_until>statement_timestamp() and capture is null
    and (p_capture->>'capturedAt')::timestamptz >= private.helpeat_outing_daily_midnight(service_day)-interval '14 minutes'
    and (p_capture->>'capturedAt')::timestamptz < private.helpeat_outing_daily_midnight(service_day)-interval '13 minutes'
    and (p_capture->>'capturedAt')::timestamptz <= statement_timestamp()
    and p_capture->>'basis' ~ '^[0-9a-f]{32}$' and p_capture->>'revision' is not null
    and jsonb_typeof(p_capture->'catalogue'->'restaurants')='array'
    and jsonb_typeof(p_capture->'bindings')='object';
  if not found then return false; end if;
  -- Split input inside the capture transaction. Each worker receives only a
  -- bounded, bilingual fragment from the one source snapshot.
  insert into private.helpeat_outing_daily_parts(publication,part,input)
  with offers as materialized (
    select offer->>'establishmentId' venue,offer
    from jsonb_array_elements(case when jsonb_typeof(p_capture->'evidence')='array'
      then p_capture->'evidence' else '[]'::jsonb end) offer
  ), parts as (
    select ((v.position-1)/8)::int part,array_agg(v.item->>'id') ids,
      jsonb_agg(v.item order by v.position) venues,
      jsonb_object_agg(v.item->>'id',p_capture->'bindings'->(v.item->>'id')) bindings,
      jsonb_object_agg(v.item->>'id',p_capture->'culinary'->(v.item->>'id')) culinary
    from jsonb_array_elements(p_capture#>'{catalogue,restaurants}') with ordinality v(item,position)
    group by (v.position-1)/8
  )
  select p_id,p.part,jsonb_build_object(
    'catalogue',jsonb_build_object('restaurants',p.venues,'dishTerms','[]'::jsonb),
    'revision',p_capture->'revision','basis',p_capture->'basis','capturedAt',p_capture->'capturedAt',
    'bindings',p.bindings,'culinary',case when jsonb_typeof(p_capture->'culinary')='object' then p.culinary end,
    'evidence',coalesce((select jsonb_agg(o.offer) from offers o where o.venue=any(p.ids)),'[]'::jsonb))
  from parts p;
  return true;
end;
$$;

create function private.helpeat_outing_daily_pending_parts(p_now timestamptz)
returns table(publication uuid,part int) language sql stable set search_path = '' as $$
  select p.publication,p.part
  from private.helpeat_outing_daily_builds b join private.helpeat_outing_daily_parts p on p.publication=b.id
  where b.service_day=(p_now at time zone 'Asia/Ho_Chi_Minh')::date+1 and b.ready_at is null
    and p.vi is null and p.attempts<2 and (p.lease_until is null or p.lease_until<=p_now)
$$;

create function private.helpeat_outing_daily_claim_part_at(p_now timestamptz)
returns jsonb language plpgsql set search_path = '' as $$
declare
  work private.helpeat_outing_daily_parts;
begin
  select p.* into work from private.helpeat_outing_daily_pending_parts(p_now) q
  join private.helpeat_outing_daily_parts p using(publication,part)
  order by p.attempts,p.part limit 1 for update of p skip locked;
  if not found then return null; end if;
  update private.helpeat_outing_daily_parts p set lease=gen_random_uuid(),lease_until=p_now+interval '2 minutes',
    attempts=p.attempts+1 where p.publication=work.publication and p.part=work.part
  returning p.* into work;
  return jsonb_build_object('id',work.publication,'part',work.part,'lease',work.lease,'capture',work.input);
end;
$$;

create function public.helpeat_outing_daily_claim_part()
returns jsonb language sql security definer set search_path = '' as $$
  select private.helpeat_outing_daily_claim_part_at(statement_timestamp())
$$;

create function public.helpeat_outing_daily_finish_part(
  p_id uuid,p_part int,p_lease uuid,p_checkout text,p_vi jsonb,p_fr jsonb,p_labels jsonb
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  work private.helpeat_outing_daily_parts;
begin
  select * into work from private.helpeat_outing_daily_parts
  where publication=p_id and part=p_part and lease=p_lease and vi is null and lease_until>statement_timestamp()
  for update;
  if not found or p_checkout is distinct from 'outing-e-index-1:menu-v14-d-3:menu-v14-e-2'
    or p_vi->>'version' is distinct from 'outing-e-index-1' or p_vi->>'version' is distinct from p_fr->>'version'
    or jsonb_typeof(p_vi#>'{catalogue,restaurants}') is distinct from 'array'
    or jsonb_typeof(p_fr#>'{catalogue,restaurants}') is distinct from 'array'
    or jsonb_typeof(p_vi->'ranking') is distinct from 'object' or jsonb_typeof(p_fr->'ranking') is distinct from 'object'
    or jsonb_typeof(p_labels) is distinct from 'object' then return false; end if;
  update private.helpeat_outing_daily_parts set vi=p_vi,fr=p_fr,labels=p_labels
  where publication=p_id and part=p_part;
  return true;
end;
$$;

create function public.helpeat_outing_daily_stage(
  p_id uuid,p_lease uuid,p_checkout text,p_vi jsonb,p_fr jsonb,p_details jsonb,p_labels jsonb default '{}'::jsonb
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  build private.helpeat_outing_daily_builds;
  captured_ids uuid[];
  detail_ids uuid[];
  vi_ids uuid[];
  fr_ids uuid[];
begin
  select * into build from private.helpeat_outing_daily_builds
  where id=p_id and lease=p_lease and lease_until>statement_timestamp() and ready_at is null
  for update;
  if not found or build.capture is null then return false; end if;
  select array_agg((v->>'id')::uuid order by v->>'id') into captured_ids
    from jsonb_array_elements(build.capture#>'{catalogue,restaurants}') v;
  select array_agg((v->>'id')::uuid order by v->>'id') into detail_ids from jsonb_array_elements(p_details) v;
  select array_agg((v->>'id')::uuid order by v->>'id') into vi_ids
    from jsonb_array_elements(p_vi#>'{catalogue,restaurants}') v;
  select array_agg((v->>'id')::uuid order by v->>'id') into fr_ids
    from jsonb_array_elements(p_fr#>'{catalogue,restaurants}') v;
  if cardinality(captured_ids) is null or cardinality(captured_ids)=0
    or captured_ids is distinct from detail_ids or captured_ids is distinct from vi_ids or captured_ids is distinct from fr_ids
    or p_checkout is distinct from 'outing-e-index-1:menu-v14-d-3:menu-v14-e-2'
    or p_vi->>'version' is distinct from 'outing-e-index-1' or p_vi->>'version' is distinct from p_fr->>'version'
    or p_vi#>'{catalogue,dishTerms}' is null
    or p_vi#>'{catalogue,dishTerms}' is distinct from p_fr#>'{catalogue,dishTerms}'
    or jsonb_typeof(p_vi->'ranking') is distinct from 'object'
    or jsonb_typeof(p_fr->'ranking') is distinct from 'object'
    or jsonb_typeof(p_labels) is distinct from 'object'
    or exists(select from unnest(captured_ids) as v(id)
      where not (p_vi->'ranking' ? v.id::text and p_fr->'ranking' ? v.id::text))
    or p_details is distinct from build.capture#>'{catalogue,restaurants}'
    or exists (
      select from jsonb_array_elements(p_vi#>'{catalogue,restaurants}') with ordinality vi(item,n)
      join jsonb_array_elements(p_fr#>'{catalogue,restaurants}') with ordinality fr(item,n) using(n)
      where vi.item-'culinaryD' is distinct from fr.item-'culinaryD'
    )
  then return false; end if;

  insert into private.helpeat_outing_daily_venues(publication,venue,organization,place_id,scope,dishes,dish_labels,detail,reports_fr)
  select p_id,(item->>'id')::uuid,(binding->>'organization')::uuid,binding->>'placeId',binding->>'scope',
    array(select value::uuid from jsonb_array_elements_text(binding->'dishes')
      union select key::uuid from jsonb_object_keys(coalesce(labels,'{}'::jsonb)) as k(key)),
    coalesce(labels,'{}'::jsonb),item,binding->'reportsFr'
  from jsonb_array_elements(p_details) item
  cross join lateral (select build.capture->'bindings'->(item->>'id') as binding,p_labels->(item->>'id') as labels) b;
  insert into private.helpeat_outing_daily_locales(publication,language,search_index)
  values (p_id,'vi',p_vi),(p_id,'fr',p_fr);
  update private.helpeat_outing_daily_builds set ready_at=clock_timestamp(),checkout=p_checkout,capture=null where id=p_id;
  delete from private.helpeat_outing_daily_parts where publication=p_id;
  return true;
end;
$$;

-- Merge the ordered fragments before midnight. The full stage applies the
-- same validation as the one-piece publication fixture.
create function private.helpeat_outing_daily_assemble_at(p_now timestamptz)
returns uuid language plpgsql set search_path = '' as $$
declare
  build private.helpeat_outing_daily_builds;
  locale text;
  indexes jsonb := '{}'::jsonb;
  labels jsonb;
  candidate jsonb;
begin
  select b.* into build from private.helpeat_outing_daily_builds b
  where service_day=(p_now at time zone 'Asia/Ho_Chi_Minh')::date+1 and ready_at is null
    and capture is not null
    and exists(select from private.helpeat_outing_daily_parts where publication=b.id)
    and not exists(select from private.helpeat_outing_daily_parts where publication=b.id and (vi is null or fr is null))
  for update skip locked;
  if not found then return null; end if;
  foreach locale in array array['vi','fr'] loop
    with parts as materialized (
      select part,case when locale='vi' then vi else fr end as idx
      from private.helpeat_outing_daily_parts where publication=build.id
    )
    select jsonb_build_object('version','outing-e-index-1','catalogue',jsonb_build_object(
      'dishTerms',build.capture#>'{catalogue,dishTerms}',
      'restaurants',(select jsonb_agg(v.item order by p.part,v.position)
        from parts p cross join lateral jsonb_array_elements(p.idx#>'{catalogue,restaurants}') with ordinality v(item,position))),
      'ranking',(select jsonb_object_agg(r.key,r.value) from parts p cross join lateral jsonb_each(p.idx->'ranking') r))
    into candidate;
    indexes := indexes || jsonb_build_object(locale,candidate);
  end loop;
  select coalesce(jsonb_object_agg(l.key,l.value),'{}'::jsonb) into labels
  from private.helpeat_outing_daily_parts p cross join lateral jsonb_each(p.labels) l where p.publication=build.id;
  update private.helpeat_outing_daily_builds set lease_until=statement_timestamp()+interval '1 minute' where id=build.id;
  if public.helpeat_outing_daily_stage(build.id,build.lease,'outing-e-index-1:menu-v14-d-3:menu-v14-e-2',
    indexes->'vi',indexes->'fr',build.capture#>'{catalogue,restaurants}',labels) then return build.id; end if;
  return null;
end;
$$;

-- An atomic switch guarded by the actual Vietnam day and a one-minute
-- window. Missed or incomplete builds leave the prior pointer untouched.
create function private.helpeat_outing_daily_activate_at(p_now timestamptz)
returns uuid language plpgsql set search_path = '' as $$
declare
  local_day date := (p_now at time zone 'Asia/Ho_Chi_Minh')::date;
  midnight timestamptz := private.helpeat_outing_daily_midnight(local_day);
  candidate uuid;
begin
  if p_now >= midnight+interval '1 minute' then return null; end if;
  select id into candidate from private.helpeat_outing_daily_builds
  where service_day=local_day and ready_at<midnight and published_at is null and checkout is not null
    and (select count(*) from private.helpeat_outing_daily_locales where publication=id)=2
  for update skip locked;
  if not found then return null; end if;
  update private.helpeat_outing_daily_builds set published_at=p_now where id=candidate;
  update private.helpeat_outing_daily_builds set superseded_at=p_now
  where id=(select publication from private.helpeat_outing_daily_active);
  insert into private.helpeat_outing_daily_active as active(publication) values(candidate)
  on conflict(singleton) do update set publication=excluded.publication;
  return candidate;
end;
$$;

create function private.helpeat_outing_daily_prune()
returns void language plpgsql set search_path = '' as $$
begin
  -- Cascade only bundles outside the continuation and recovery window.
  delete from private.helpeat_outing_daily_builds where id in (
    select b.id from private.helpeat_outing_daily_builds b
    where b.service_day < (statement_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date-2
      and b.id not in (select a.publication from private.helpeat_outing_daily_active a)
      and b.id is distinct from (select p.id from private.helpeat_outing_daily_builds p
        where p.published_at is not null and p.id not in (select a.publication from private.helpeat_outing_daily_active a)
        order by p.published_at desc limit 1)
    order by b.service_day limit 1
  );
end;
$$;

-- A live guard over the immutable publication. It checks primary keys and
-- explicit manual suppressions only. A stable V14 binding can redact only
-- the affected labels. An unbound legacy offer fences the venue instead.
create function private.helpeat_outing_daily_guard(p_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  with venues as materialized (
    select v.venue,v.dish_labels,v.scope,v.dishes,
      (e.active is distinct from true or e.organization_id is distinct from v.organization
        or e.place_id is distinct from v.place_id or w.venue is not null) as unavailable
    from private.helpeat_outing_daily_venues v
    left join public.establishments e on e.id=v.venue
    left join private.helpeat_outing_daily_withdrawn w on w.venue=v.venue
    where v.publication=p_id
  ), invalid as materialized (
    select v.venue,v.dish_labels->a.dish_id::text labels
    from venues v join private.restaurant_dishes a
    on a.scope=v.scope and a.dish_id=any(v.dishes) and a.origin='manual' and not a.enabled
  ), denied as materialized (
    select venue from venues where unavailable
    union select venue from invalid where labels is null
  ), masks as (
    select i.venue,jsonb_agg(distinct labels.value order by labels.value) labels
    from invalid i cross join lateral jsonb_array_elements_text(i.labels) labels(value)
    where not exists(select from denied d where d.venue=i.venue) group by i.venue
  )
  select jsonb_build_object(
    'denied',coalesce((select jsonb_agg(venue order by venue) from denied),'[]'::jsonb),
    'masked',coalesce((select jsonb_object_agg(venue,labels) from masks),'{}'::jsonb))
$$;

create function private.helpeat_outing_daily_servable(p_id uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select from private.helpeat_outing_daily_builds b
    where b.id=p_id and b.published_at is not null and b.published_at<=statement_timestamp()
      and (b.superseded_at > statement_timestamp()-interval '24 hours'
        or exists(select from private.helpeat_outing_daily_active a where a.publication=b.id))
  )
$$;

create function public.helpeat_outing_daily_index(p_language text,p_publication uuid default null,
  p_started_at timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  started timestamptz := clock_timestamp();
  requested uuid := p_publication;
  payload jsonb;
begin
  if requested is null then
    select a.publication into requested from private.helpeat_outing_daily_active a
    join private.helpeat_outing_daily_builds b on b.id=a.publication
    where p_started_at is null or b.published_at<=p_started_at;
    if requested is null and p_started_at is not null then
      select b.id into requested from private.helpeat_outing_daily_builds b
      where b.published_at<=p_started_at order by b.published_at desc limit 1;
    end if;
  end if;
  if not private.helpeat_outing_daily_servable(requested) then return null; end if;
  select jsonb_build_object('publication',requested,'revision',b.revision,'checkout',b.checkout,'index',l.search_index)
    || private.helpeat_outing_daily_guard(requested)
  into payload from private.helpeat_outing_daily_locales l
  join private.helpeat_outing_daily_builds b on b.id=l.publication
  where l.publication=requested and l.language=p_language;
  return payload || jsonb_build_object('sql_ms',extract(epoch from clock_timestamp()-started)*1000);
end;
$$;

create function public.helpeat_outing_daily_details(p_language text,p_publication uuid,p_ids uuid[],
  p_denied uuid[],p_masked jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  started timestamptz := clock_timestamp();
  items jsonb;
begin
  if p_language not in ('vi','fr') or p_ids is null or cardinality(p_ids)>20
    or not private.helpeat_outing_daily_servable(p_publication)
    or private.helpeat_outing_daily_guard(p_publication) is distinct from
      jsonb_build_object('denied',p_denied,'masked',p_masked)
    or p_ids && p_denied then return null; end if;
  select coalesce(jsonb_agg(
    case when p_language='fr' then v.detail || jsonb_build_object('reportSheets',v.reports_fr) else v.detail end
    order by ids.ord),'[]'::jsonb)
  into items from unnest(p_ids) with ordinality ids(id,ord)
  join private.helpeat_outing_daily_venues v on v.publication=p_publication and v.venue=ids.id;
  return jsonb_build_object('items',items,'sql_ms',extract(epoch from clock_timestamp()-started)*1000);
end;
$$;

create function public.helpeat_outing_daily_check(p_publication uuid,p_denied uuid[],p_masked jsonb default '{}'::jsonb)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.helpeat_outing_daily_servable(p_publication)
    and private.helpeat_outing_daily_guard(p_publication) is not distinct from
      jsonb_build_object('denied',p_denied,'masked',p_masked)
$$;

create function public.helpeat_outing_daily_zones(p_language text)
returns text[] language sql stable security definer set search_path = '' as $$
  with active as materialized (
    select a.publication,private.helpeat_outing_daily_guard(a.publication)->'denied' denied
    from private.helpeat_outing_daily_active a
  )
  select coalesce(array_agg(distinct item.zone order by item.zone) filter(where item.zone<>''),'{}'::text[])
  from active a
  join private.helpeat_outing_daily_locales l on l.publication=a.publication and l.language=p_language
  cross join lateral jsonb_array_elements(l.search_index#>'{catalogue,restaurants}') v
  cross join lateral jsonb_array_elements_text(coalesce(v->'zones','[]'::jsonb)) item(zone)
  where not (a.denied ? (v->>'id'))
$$;

revoke all on function private.helpeat_outing_daily_midnight(date),private.helpeat_outing_daily_activate_at(timestamptz),
  private.helpeat_outing_daily_capture_at(uuid,uuid,text,timestamptz),
  private.helpeat_outing_daily_pending_parts(timestamptz),private.helpeat_outing_daily_claim_part_at(timestamptz),
  private.helpeat_outing_daily_assemble_at(timestamptz),
  private.helpeat_outing_daily_prune(),private.helpeat_outing_daily_guard(uuid),private.helpeat_outing_daily_servable(uuid)
  from public,anon,authenticated,service_role;
revoke all on function public.helpeat_outing_daily_claim(),public.helpeat_outing_d_catalog(uuid,uuid,text),
  public.helpeat_outing_daily_claim_part(),public.helpeat_outing_daily_finish_part(uuid,int,uuid,text,jsonb,jsonb,jsonb),
  public.helpeat_outing_daily_store(uuid,uuid,jsonb),public.helpeat_outing_daily_stage(uuid,uuid,text,jsonb,jsonb,jsonb,jsonb),
  public.helpeat_outing_daily_index(text,uuid,timestamptz),public.helpeat_outing_daily_details(text,uuid,uuid[],uuid[],jsonb),
  public.helpeat_outing_daily_check(uuid,uuid[],jsonb),public.helpeat_outing_daily_zones(text)
  from public,anon,authenticated,service_role;
grant execute on function public.helpeat_outing_daily_claim(),public.helpeat_outing_d_catalog(uuid,uuid,text),
  public.helpeat_outing_daily_claim_part(),public.helpeat_outing_daily_finish_part(uuid,int,uuid,text,jsonb,jsonb,jsonb),
  public.helpeat_outing_daily_store(uuid,uuid,jsonb),public.helpeat_outing_daily_stage(uuid,uuid,text,jsonb,jsonb,jsonb,jsonb),
  public.helpeat_outing_daily_index(text,uuid,timestamptz),public.helpeat_outing_daily_details(text,uuid,uuid[],uuid[],jsonb),
  public.helpeat_outing_daily_check(uuid,uuid[],jsonb),public.helpeat_outing_daily_zones(text) to service_role;

notify pgrst, 'reload schema';
commit;
