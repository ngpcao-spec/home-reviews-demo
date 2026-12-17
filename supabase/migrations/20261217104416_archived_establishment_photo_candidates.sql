begin;

-- These URLs are a fallback for an already authorized establishment. A shared
-- receipt can contribute only when it belongs to the same verified Google place.
create function private.archived_establishment_photo_candidates(p_establishment uuid)
returns text[]
language sql stable security definer
set search_path = ''
as $$
  with target as materialized (
    select e.id, e.organization_id, nullif(e.google_id, '') as cid, nullif(e.place_id, '') as place_id
    from public.establishments e
    where e.id = p_establishment and e.active
      and (select auth.uid()) is not null
      and (select private.is_org_member(e.organization_id))
  ), sources as (
    select id, organization_id from target
    union
    select e.id, e.organization_id
    from target t
    join private.shared_restaurant_establishments mine on mine.establishment_id = t.id
    join private.shared_restaurant_establishments other on other.restaurant_id = mine.restaurant_id
    join public.establishments e on e.id = other.establishment_id
      and e.place_id = t.place_id and e.google_id = t.cid
  ), archived as (
    select p.raw_payload as place, coalesce(p.provider_last_seen_at, p.created_at) as observed_at
    from sources s
    join public.reviews r on r.establishment_id = s.id and r.organization_id = s.organization_id
    join public.review_provider_payloads p on p.review_id = r.id and p.provider = 'apify'
    union all
    select s.raw_place_payload, s.captured_at
    from sources a
    join public.establishment_snapshots s on s.establishment_id = a.id and s.organization_id = a.organization_id
    where s.provider = 'apify'
    union all
    select jsonb_build_object('cid', p.profile #>> '{identity,cid}',
      'placeId', p.profile #>> '{identity,place_id}', 'imageUrl', p.profile #>> '{contacts,primary_photo_url}'), p.observed_at
    from sources s
    join private.google_place_profiles p on p.establishment_id = s.id and p.organization_id = s.organization_id
    union all
    select jsonb_build_object('cid', t.cid, 'placeId', t.place_id, 'imageUrl', j.candidate_snapshot->>'photoUrl'),
      j.finished_at
    from sources s
    cross join target t
    join public.initial_import_jobs j on j.establishment_id = s.id and j.organization_id = s.organization_id
    where j.status = 'completed' and j.expected_google_id in (t.cid, t.place_id)
  ), matched as (
    select a.place, a.observed_at
    from archived a cross join target t
    cross join lateral (
      select nullif(a.place->>'cid', '') as cid, nullif(a.place->>'placeId', '') as place_id
    ) imported
    where (imported.cid = t.cid or imported.place_id = t.place_id)
      and (imported.cid is null or t.cid is null or imported.cid = t.cid)
      and (imported.place_id is null or t.place_id is null or imported.place_id = t.place_id)
  ), candidates as (
    select btrim(photo.url) as url, max(a.observed_at) as observed_at
    from matched a
    cross join lateral (
      select a.place->>'imageUrl' as url
      union all
      select url from jsonb_array_elements_text(case
        when jsonb_typeof(a.place->'imageUrls') = 'array' then a.place->'imageUrls' else '[]'::jsonb end) photo(url)
    ) photo
    where length(btrim(photo.url)) <= 1500
      and btrim(photo.url) ~ '^https://(lh[0-9]+|gz[0-9]+)\.googleusercontent\.com/[^[:space:]]+$'
    group by btrim(photo.url)
  )
  select coalesce(array_agg(url order by observed_at desc nulls last, url), '{}'::text[])
  from candidates;
$$;

revoke all on function private.archived_establishment_photo_candidates(uuid) from public, anon, authenticated;
grant execute on function private.archived_establishment_photo_candidates(uuid) to authenticated;

create function public.archived_establishment_photo_candidates(p_establishment uuid)
returns text[]
language sql stable security invoker
set search_path = ''
as $$
  select private.archived_establishment_photo_candidates(p_establishment);
$$;

revoke all on function public.archived_establishment_photo_candidates(uuid) from public, anon, authenticated;
grant execute on function public.archived_establishment_photo_candidates(uuid) to authenticated;

commit;
