begin;

create table private.helpeat_outing_fast_publications (
  language text primary key check (language in ('vi','fr')),
  publication_id uuid not null,
  basis text not null,
  revision bigint,
  source text not null check (source in ('projected','overlay')),
  search_index jsonb not null,
  published_at timestamptz not null default statement_timestamp()
);
create table private.helpeat_outing_fast_venues (
  language text not null references private.helpeat_outing_fast_publications(language) on delete cascade,
  establishment_id uuid not null,
  venue jsonb not null,
  primary key (language,establishment_id)
);
create table private.helpeat_outing_fast_leases (
  language text primary key check (language in ('vi','fr')),
  lease_id uuid not null,
  basis text not null,
  expires_at timestamptz not null
);

-- Use committed row versions as a validity witness. This is deliberately
-- independent of Daily and of the common projection's worker. It never reads
-- raw menus, builds offers, acquires the shared pilot lock, or calls a source
-- function on the request path. Keep the V14 publication and proof predicates
-- in sync with helpeat_outing_d_catalog when changing the catalogue contract.
create function private.helpeat_outing_fast_basis()
returns text language sql stable set search_path='' as $$
  with published as materialized (
    select p.outing_revision
    from private.helpeat_common_publication p cross join private.helpeat_common_rollout r
    where p.enabled and r.outing_active and p.terms is not null
      and p.reconciled_at is not null and p.reports_reconciled_at is not null
      and not exists (select from private.helpeat_common_changes where report_error is not null)
  ), active as materialized (
    select e.id,e.organization_id,e.place_id from public.establishments e
    where e.active and exists (select from published)
  ), links as materialized (
    select l.establishment_id,l.restaurant_id,l.organization_id
    from private.shared_restaurant_establishments l join active e on e.id=l.establishment_id
  ), scopes as materialized (
    select 'establishment:'||id::text as scope from active
    union select 'shared:'||restaurant_id::text from links
  ), targets as materialized (
    select t.scope,t.establishment_id,t.published_id,t.published_source_run,t.xmin::text as row_version
    from private.menu_dish_ai_targets t join active e on e.id=t.establishment_id
  ), published_targets as materialized (
    select distinct t.scope,t.published_source_run
    from targets t join private.menu_dish_ai_runs r on r.id=t.published_id
    where t.published_source_run is not null and r.contract='menu-dish-ai-v14' and r.status='succeeded'
  ), proof_versions as (
    select 'e:'||e.scope||':'||e.run_id||':'||e.source_row||':'||e.xmin::text as marker
    from published_targets t join private.dish_menu_evidence e on (e.scope,e.run_id)=(t.scope,t.published_source_run)
    union all
    select 'v:'||v.scope||':'||v.source_run||':'||v.classification_id||':'||v.source_row||':'||v.dish_id||':'||v.xmin::text
    from published_targets t join private.menu_v14_variant_reviews v on (v.scope,v.source_run)=(t.scope,t.published_source_run)
    union all
    select 'd:'||a.scope||':'||a.dish_id||':'||a.xmin::text
    from scopes s join private.restaurant_dishes a using(scope)
    union all
    select 'p:'||p.scope||':'||p.xmin::text from scopes s join private.restaurant_dish_profiles p using(scope)
  )
  select md5(jsonb_build_array('outing-e-index-1','menu-v14-d-3','menu-v14-e-2',p.outing_revision,
    (select jsonb_agg(jsonb_build_array(c.establishment_id,c.change_id,c.mask & 7) order by c.establishment_id)
      from private.helpeat_common_changes c where c.mask & 7 > 0),
    (select jsonb_agg(to_jsonb(e) order by e.id) from active e),
    (select jsonb_agg(to_jsonb(t) order by t.scope,t.establishment_id) from targets t),
    (select string_agg(r.id::text||':'||r.xmin::text,',' order by r.id)
      from private.menu_dish_ai_runs r where r.id in (select t.published_id from targets t)),
    (select string_agg(marker,',' order by marker collate "C") from proof_versions),
    (select string_agg(n.id::text||':'||n.xmin::text,',' order by n.id) from private.dish_names n),
    (select jsonb_agg(jsonb_build_array(s.enabled,s.admission_contract)) from private.menu_dish_ai_settings s where s.singleton),
    (select jsonb_agg(jsonb_build_array(l.batch_id,l.establishment_id,l.xmin::text) order by l.batch_id,l.establishment_id)
      from private.helpeat_menu_cleanup_batches b join private.helpeat_menu_cleanup_lots l on l.batch_id=b.id where b.active),
    (select enabled from private.shared_restaurant_runtime where singleton),
    (select jsonb_agg(to_jsonb(l) order by l.establishment_id,l.restaurant_id) from links l),
    (select jsonb_agg(s.place_id order by s.place_id) from private.shared_restaurant_pilot_places s),
    (select jsonb_agg(jsonb_build_array(s.restaurant_id,s.organization_id) order by s.restaurant_id,s.organization_id)
      from private.shared_restaurant_subscriptions s where exists(select from links l
        where (l.restaurant_id,l.organization_id)=(s.restaurant_id,s.organization_id)))
  )::text) from published p;
$$;

create function public.helpeat_outing_fast_index(p_language text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  started timestamptz := clock_timestamp();
  snapshot private.helpeat_outing_fast_publications;
begin
  with witness as materialized (select private.helpeat_outing_fast_basis() as basis)
  select p.* into snapshot from private.helpeat_outing_fast_publications p join witness w using(basis)
    where p.language=p_language;
  return jsonb_build_object('publication',snapshot.publication_id,'revision',snapshot.revision,
    'source',snapshot.source,'index',snapshot.search_index,
    'sql_ms',extract(epoch from clock_timestamp()-started)*1000);
end;
$$;

create function public.helpeat_outing_fast_details(p_language text,p_publication uuid,p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  started timestamptz := clock_timestamp();
  items jsonb;
begin
  if coalesce(cardinality(p_ids),0) not between 1 and 20
     or (select count(distinct id) from unnest(p_ids) as x(id))<>cardinality(p_ids) then
    raise exception 'Invalid outing candidate IDs' using errcode='22023';
  end if;
  with witness as materialized (select private.helpeat_outing_fast_basis() as basis)
  select jsonb_agg(v.venue order by requested.slot) into items
  from private.helpeat_outing_fast_publications p join witness w using(basis)
  cross join unnest(p_ids) with ordinality as requested(id,slot)
  join private.helpeat_outing_fast_venues v on v.language=p.language and v.establishment_id=requested.id
  join public.establishments e on e.id=requested.id and e.active
    and e.place_id is not distinct from v.venue->>'placeId'
  where p.language=p_language and p.publication_id=p_publication;
  return jsonb_build_object('items',case when jsonb_array_length(items)=cardinality(p_ids) then items end,
    'sql_ms',extract(epoch from clock_timestamp()-started)*1000);
end;
$$;

-- A mismatch starts at most one refresh per language. The previous published
-- index remains intact. A lease release is not needed after an interruption.
create function public.helpeat_outing_fast_claim(p_language text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  current_basis text;
  lease uuid;
begin
  if p_language is null or p_language not in ('vi','fr') then
    raise exception 'Invalid language' using errcode='22023';
  end if;
  if exists(select from private.helpeat_outing_fast_leases where language=p_language and expires_at>statement_timestamp())
     or not pg_try_advisory_xact_lock(hashtextextended('helpeat-outing-fast:'||p_language,0)) then return null; end if;
  current_basis:=private.helpeat_outing_fast_basis();
  if current_basis is null or exists(select from private.helpeat_outing_fast_publications
    where language=p_language and basis=current_basis) then return null; end if;
  insert into private.helpeat_outing_fast_leases as l (language,lease_id,basis,expires_at)
  values (p_language,gen_random_uuid(),current_basis,statement_timestamp()+interval '90 seconds')
  on conflict(language) do update set lease_id=excluded.lease_id,basis=excluded.basis,expires_at=excluded.expires_at
    where l.expires_at<=statement_timestamp()
  returning lease_id into lease;
  return lease;
end;
$$;

-- Use the original RPC path so the existing read-only shared-pilot guard
-- applies. The lease and the legacy data are checked in the same snapshot.
create function public.helpeat_outing_d_catalog(p_language text,p_algorithm text,p_lease uuid)
returns table(catalogue json,revision bigint,source text,sql_ms double precision,basis text,
  observed_at timestamptz,culinary jsonb,evidence jsonb)
language plpgsql stable security definer set search_path='' set default_transaction_isolation='repeatable read' as $$
begin
  if not exists(select from private.helpeat_outing_fast_leases l where l.language=p_language and l.lease_id=p_lease
    and l.expires_at>statement_timestamp() and l.basis=private.helpeat_outing_fast_basis()) then return; end if;
  return query select * from public.helpeat_outing_d_catalog(p_language,p_algorithm);
end;
$$;

create function public.helpeat_outing_fast_publish(p_language text,p_lease uuid,p_revision bigint,p_source text,
  p_index jsonb,p_venues jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  lease private.helpeat_outing_fast_leases;
  venue_count integer;
begin
  if p_language is null or p_language not in ('vi','fr')
     or not pg_try_advisory_xact_lock(hashtextextended('helpeat-outing-fast:'||p_language,0)) then return false; end if;
  select * into lease from private.helpeat_outing_fast_leases where language=p_language and lease_id=p_lease
    and expires_at>statement_timestamp() for update;
  if not found then return false; end if;
  if p_source is null or p_source not in ('projected','overlay')
     or lease.basis is distinct from private.helpeat_outing_fast_basis() then
    delete from private.helpeat_outing_fast_leases where language=p_language and lease_id=p_lease;
    return false;
  end if;
  if jsonb_typeof(p_venues) is distinct from 'array'
     or p_index->>'version' is distinct from 'outing-e-index-1'
     or jsonb_typeof(p_index#>'{catalogue,restaurants}') is distinct from 'array'
     or jsonb_typeof(p_index#>'{catalogue,dishTerms}') is distinct from 'array'
     or jsonb_typeof(p_index->'ranking') is distinct from 'object'
     or (pg_column_size(p_index)::bigint+pg_column_size(p_venues))>25000000 then
    raise exception 'Invalid outing publication' using errcode='22023';
  end if;
  venue_count:=jsonb_array_length(p_venues);
  if venue_count<>jsonb_array_length(p_index#>'{catalogue,restaurants}')
    or venue_count<>(select count(distinct v->>'id') from jsonb_array_elements(p_venues) v)
    or exists (
      select from jsonb_array_elements(p_index#>'{catalogue,restaurants}') with ordinality as item(head,slot)
      left join public.establishments e on e.id=(item.head->>'id')::uuid and e.active
      where e.id is null or e.place_id is distinct from item.head->>'placeId'
        or item.head->>'id' is distinct from (p_venues->(item.slot::int-1))->>'id'
        or item.head->>'placeId' is distinct from (p_venues->(item.slot::int-1))->>'placeId'
        or not (p_index->'ranking' ? (item.head->>'id'))
    ) or (p_source='projected' and (
      p_revision is distinct from (select outing_revision from private.helpeat_common_publication)
      or exists(select from private.helpeat_common_changes where mask & 7 > 0)
      or exists (
        select c.establishment_id from private.helpeat_common_catalog c join public.establishments e
          on e.id=c.establishment_id and e.active
        except select (item->>'id')::uuid from jsonb_array_elements(p_venues) item
      ) or exists (
        select (item->>'id')::uuid from jsonb_array_elements(p_venues) item
        except select establishment_id from private.helpeat_common_catalog
      )
    )) then
    raise exception 'Incoherent outing publication' using errcode='22023';
  end if;

  insert into private.helpeat_outing_fast_publications(language,publication_id,basis,revision,source,search_index)
  values(p_language,p_lease,lease.basis,p_revision,p_source,p_index)
  on conflict(language) do update set publication_id=excluded.publication_id,basis=excluded.basis,
    revision=excluded.revision,source=excluded.source,search_index=excluded.search_index,published_at=statement_timestamp();
  insert into private.helpeat_outing_fast_venues as current(language,establishment_id,venue)
  select p_language,(v->>'id')::uuid,v-'culinaryD' from jsonb_array_elements(p_venues) v
  on conflict(language,establishment_id) do update set venue=excluded.venue where current.venue is distinct from excluded.venue;
  delete from private.helpeat_outing_fast_venues v where v.language=p_language and v.establishment_id not in
    (select (item->>'id')::uuid from jsonb_array_elements(p_venues) item);
  delete from private.helpeat_outing_fast_leases where language=p_language and lease_id=p_lease;
  return true;
end;
$$;

alter table private.helpeat_outing_fast_publications enable row level security;
alter table private.helpeat_outing_fast_venues enable row level security;
alter table private.helpeat_outing_fast_leases enable row level security;
revoke all on private.helpeat_outing_fast_publications,private.helpeat_outing_fast_venues,private.helpeat_outing_fast_leases
  from public,anon,authenticated,service_role;
revoke all on function private.helpeat_outing_fast_basis() from public,anon,authenticated,service_role;
revoke all on function public.helpeat_outing_fast_index(text),public.helpeat_outing_fast_details(text,uuid,uuid[]),
  public.helpeat_outing_fast_claim(text),public.helpeat_outing_fast_publish(text,uuid,bigint,text,jsonb,jsonb),
  public.helpeat_outing_d_catalog(text,text,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.helpeat_outing_fast_index(text),public.helpeat_outing_fast_details(text,uuid,uuid[]),
  public.helpeat_outing_fast_claim(text),public.helpeat_outing_fast_publish(text,uuid,bigint,text,jsonb,jsonb),
  public.helpeat_outing_d_catalog(text,text,uuid) to service_role;

notify pgrst,'reload schema';
commit;
