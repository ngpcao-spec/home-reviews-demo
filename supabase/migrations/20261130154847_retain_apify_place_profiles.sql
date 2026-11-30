begin;
set local lock_timeout = '5s';

-- A verified import or a saved review observation has no dedicated price job.
alter table private.google_place_profiles alter column job_id drop not null;

create table private.apify_place_lookup_profiles (
  diagnostic_id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null,
  run_id text not null,
  dataset_id text not null,
  profile jsonb not null,
  created_at timestamptz not null default clock_timestamp()
);
create index apify_place_lookup_profiles_created_at on private.apify_place_lookup_profiles(created_at);
alter table private.apify_place_lookup_profiles enable row level security;
revoke all on private.apify_place_lookup_profiles from public, anon, authenticated, service_role;

create function private.fill_google_place_profile(p_saved jsonb, p_source jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select p_saved || jsonb_build_object(
    'identity', (p_saved->'identity') || (select coalesce(jsonb_object_agg(key,value),'{}'::jsonb)
      from jsonb_each(p_source->'identity') f(key,value) where value <> 'null'::jsonb
        and p_saved#>>array['identity',key] is null and key not in ('source','observed_at','collection_language','source_fields')),
    'categories', case when jsonb_array_length(p_saved#>'{categories,raw}') = 0
      and jsonb_array_length(p_source#>'{categories,raw}') > 0 then p_source->'categories' else p_saved->'categories' end,
    'hours', case when jsonb_array_length(p_saved#>'{hours,weekly}') = 0
      and jsonb_array_length(p_source#>'{hours,weekly}') > 0
      then (p_source->'hours') || case when p_source#>>'{hours,timezone}' is null and p_saved#>>'{hours,timezone}' is not null
        then jsonb_build_object('timezone',p_saved#>'{hours,timezone}','timezone_source',p_saved#>'{hours,timezone_source}') else '{}' end
      else p_saved->'hours' end);
$$;
revoke all on function private.fill_google_place_profile(jsonb,jsonb) from public, anon, authenticated, service_role;

create function private.valid_apify_place_profile(p jsonb, cid text, place_id text, origin text)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(
    p->>'version' = 'google-place-profile-v1' and octet_length(p::text) <= 50000
    and cid ~ '^[0-9]{1,20}$' and place_id ~ '^ChIJ[A-Za-z0-9_-]+$'
    and p#>>'{identity,cid}' = cid and p#>>'{identity,place_id}' = place_id
    and p#>>'{identity,source}' = origin and p#>>'{identity,collection_language}' in ('vi','fr')
    and case when pg_input_is_valid(p#>>'{identity,observed_at}','timestamptz')
      then (p#>>'{identity,observed_at}')::timestamptz between '2000-01-01'::timestamptz and statement_timestamp()+interval '5 minutes'
      else false end
    and jsonb_typeof(p#>'{categories,raw}') = 'array' and jsonb_typeof(p#>'{hours,weekly}') = 'array'
    and case when p#>>'{identity,coordinates}' is null then true
      when jsonb_typeof(p#>'{identity,coordinates,latitude}') = 'number'
        and jsonb_typeof(p#>'{identity,coordinates,longitude}') = 'number'
      then (p#>>'{identity,coordinates,latitude}')::numeric between -90 and 90
        and (p#>>'{identity,coordinates,longitude}')::numeric between -180 and 180
        and ((p#>>'{identity,coordinates,latitude}')::numeric <> 0 or (p#>>'{identity,coordinates,longitude}')::numeric <> 0)
      else false end, false);
$$;
revoke all on function private.valid_apify_place_profile(jsonb,text,text,text) from public, anon, authenticated, service_role;

create function public.stage_apify_place_lookup(p_diagnostic uuid,p_org uuid,p_user uuid,p_run text,p_dataset text,p_profile jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(p_run,'') !~ '^[A-Za-z0-9]{1,64}$' or coalesce(p_dataset,'') !~ '^[A-Za-z0-9]{1,64}$'
    or not private.valid_apify_place_profile(p_profile,p_profile#>>'{identity,cid}',p_profile#>>'{identity,place_id}','google_maps_lookup')
    or not exists(select 1 from public.organization_members where organization_id=p_org and user_id=p_user)
  then return false; end if;
  delete from private.apify_place_lookup_profiles where created_at < clock_timestamp()-interval '1 day';
  insert into private.apify_place_lookup_profiles(diagnostic_id,organization_id,user_id,run_id,dataset_id,profile)
  values(p_diagnostic,p_org,p_user,p_run,p_dataset,p_profile) on conflict (diagnostic_id) do nothing;
  return found;
end$$;
revoke all on function public.stage_apify_place_lookup(uuid,uuid,uuid,text,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.stage_apify_place_lookup(uuid,uuid,uuid,text,text,jsonb) to service_role;

create function private.store_apify_place_profile(p_establishment uuid,p_org uuid,p_profile jsonb,p_source jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare e public.establishments; previous private.google_place_profiles; combined jsonb; binding jsonb; origin text := p_source->>'source';
begin
  select * into e from public.establishments where id=p_establishment and organization_id=p_org and active for update;
  if not found or origin is null or origin not in ('google_maps_lookup','google_maps_initial_import','google_maps_review_archive')
    or not private.valid_apify_place_profile(p_profile,e.google_id,e.place_id,origin) then return false; end if;
  if p_profile#>>'{identity,coordinates}' is null and p_profile#>>'{identity,address}' is null and p_profile#>>'{identity,city}' is null
    and jsonb_array_length(p_profile#>'{categories,raw}')=0 and jsonb_array_length(p_profile#>'{hours,weekly}')=0 then return false; end if;
  select * into previous from private.google_place_profiles where establishment_id=e.id for update;
  if found then
    if (previous.organization_id,previous.profile#>>'{identity,cid}',previous.profile#>>'{identity,place_id}')
      is distinct from (e.organization_id,e.google_id,e.place_id) then return false; end if;
    combined := private.fill_google_place_profile(previous.profile,p_profile);
    if combined=previous.profile then return false; end if;
  else
    combined := p_profile;
  end if;
  binding := coalesce(previous.profile->'binding',jsonb_build_object('establishment_id',e.id,'organization_id',e.organization_id));
  if previous.job_id is not null and not binding?'dedicated_projection_md5' then
    binding := binding || jsonb_build_object('dedicated_projection_md5',md5(previous.profile::text));
  end if;
  binding := binding || jsonb_build_object('apify_sources',coalesce(binding->'apify_sources','[]'::jsonb) || jsonb_build_array(
    p_source || jsonb_build_object('observed_at',p_profile#>'{identity,observed_at}','language',p_profile#>'{identity,collection_language}',
      'fields', (select coalesce(jsonb_agg(key order by key),'[]'::jsonb)
        from jsonb_each(combined->'identity') f(key,value)
        where value is distinct from previous.profile#>array['identity',key]
          and value <> 'null'::jsonb and key not in ('source','observed_at','collection_language','source_fields'))
        || case when combined->'categories' is distinct from previous.profile->'categories' and jsonb_array_length(combined#>'{categories,raw}')>0 then '["categories"]'::jsonb else '[]'::jsonb end
        || case when combined->'hours' is distinct from previous.profile->'hours' and jsonb_array_length(combined#>'{hours,weekly}')>0 then '["hours"]'::jsonb else '[]'::jsonb end)));
  combined := combined || jsonb_build_object('binding',binding);
  insert into private.google_place_profiles(establishment_id,organization_id,job_id,observed_at,profile)
  values(e.id,e.organization_id,previous.job_id,coalesce(previous.observed_at,(p_profile#>>'{identity,observed_at}')::timestamptz),combined)
  on conflict(establishment_id) do update set profile=excluded.profile, stored_at=clock_timestamp();
  update public.restaurant_recommendation_sheets set metadata=jsonb_set(metadata,'{google_place_profile}',combined),
    updated_at=clock_timestamp() where establishment_id=e.id and organization_id=e.organization_id
    and metadata->'google_place_profile' is distinct from combined;
  return true;
end$$;
revoke all on function private.store_apify_place_profile(uuid,uuid,jsonb,jsonb) from public, anon, authenticated, service_role;

create function private.finish_initial_apify_place(j public.initial_import_jobs,p_establishment uuid,p_profile jsonb)
returns void language plpgsql set search_path = '' as $$
declare lookup private.apify_place_lookup_profiles;
begin
  if j.request_kind is distinct from 'initial' then return; end if;
  if j.provider_status='SUCCEEDED' and j.provider_run_id is not null and j.provider_dataset_id is not null
    and p_profile#>>'{identity,cid}'=j.expected_google_id and p_profile#>>'{identity,collection_language}'=j.preferred_language then
    perform private.store_apify_place_profile(p_establishment,j.organization_id,p_profile,jsonb_build_object(
      'source','google_maps_initial_import','initial_job_id',j.id,'run_id',j.provider_run_id,'dataset_id',j.provider_dataset_id));
  end if;
  select * into lookup from private.apify_place_lookup_profiles where diagnostic_id=j.resolution_diagnostic_id
    and organization_id=j.organization_id and user_id=j.user_id and created_at > clock_timestamp()-interval '1 day'
    and profile#>>'{identity,cid}'=j.expected_google_id;
  if found then
    perform private.store_apify_place_profile(p_establishment,j.organization_id,lookup.profile,jsonb_build_object(
      'source','google_maps_lookup','diagnostic_id',lookup.diagnostic_id,'run_id',lookup.run_id,'dataset_id',lookup.dataset_id));
    delete from private.apify_place_lookup_profiles where diagnostic_id=lookup.diagnostic_id;
  end if;
end$$;
revoke all on function private.finish_initial_apify_place(public.initial_import_jobs,uuid,jsonb) from public, anon, authenticated, service_role;

do $migration$
declare
  definition text := pg_get_functiondef('public.finalize_initial_import_job(uuid,text,uuid,text,timestamptz,timestamptz,jsonb)'::regprocedure);
  update_anchor constant text := '  update public.initial_import_jobs set establishment_id=p_establishment_id,status=''completed'',';
  result_anchor constant text := 'result=coalesce(p_result,''{}''::jsonb)||jsonb_build_object';
begin
  if strpos(definition,update_anchor)=0 or strpos(definition,result_anchor)=0 then raise exception 'APIFY_PLACE_FINALIZE_ANCHOR_CHANGED'; end if;
  execute replace(replace(definition,update_anchor,
    '  perform private.finish_initial_apify_place(v_job,p_establishment_id,p_result->''apifyPlaceProfile'');' || chr(10) || update_anchor),
    result_anchor,'result=(coalesce(p_result,''{}''::jsonb)-''apifyPlaceProfile'')||jsonb_build_object');
end
$migration$;

-- Dedicated profiles retain their existing validation. If that worker is
-- enabled in the future, it can complete a profile previously saved by import.
do $migration$
declare
  definition text := pg_get_functiondef('private.persist_google_place_profile(uuid,jsonb)'::regprocedure);
  anchor constant text := ' saved=p_profile||jsonb_build_object(''binding'',binding);';
  insert_anchor constant text := 'values(e.id,e.organization_id,j.id,(p_profile#>>''{identity,observed_at}'')::timestamptz,saved) on conflict(establishment_id) do nothing;';
begin
  if strpos(definition,anchor)=0 or strpos(definition,insert_anchor)=0 then raise exception 'APIFY_PLACE_DETAIL_ANCHOR_CHANGED'; end if;
  definition := replace(definition,anchor,anchor || $patch$
 if exists (select 1 from private.google_place_profiles g where g.establishment_id=e.id and g.job_id=j.id
   and g.profile#>>'{binding,dedicated_projection_md5}'=md5(saved::text)) then return true; end if;
 select private.fill_google_place_profile(saved,g.profile)
   || jsonb_build_object('binding',binding||jsonb_build_object(
        'apify_sources',g.profile#>'{binding,apify_sources}','dedicated_projection_md5',md5(saved::text)))
 into v from private.google_place_profiles g where g.establishment_id=e.id and g.organization_id=e.organization_id
   and g.job_id is null and g.profile#>>'{identity,cid}'=e.google_id and g.profile#>>'{identity,place_id}'=e.place_id;
 if found then
   update private.google_place_profiles set profile=v,job_id=j.id,observed_at=(p_profile#>>'{identity,observed_at}')::timestamptz,
     stored_at=clock_timestamp() where establishment_id=e.id;
   saved := v;
 end if;
$patch$);
  execute definition;
end
$migration$;

-- Preserve the existing classifier evidence boundary for dedicated details.
-- Imported categories remain geographical/catalogue metadata.
do $migration$
declare
  definition text := pg_get_functiondef('private.menu_street_food_evidence(uuid,text,boolean)'::regprocedure);
  anchor constant text := '    and nullif(g.profile#>>''{binding,run_id}'','''') is not null';
begin
  if strpos(definition,anchor)=0 then raise exception 'APIFY_PLACE_CLASSIFICATION_ANCHOR_CHANGED'; end if;
  execute replace(definition,anchor,anchor || chr(10) || '    and g.profile#>>''{categories,source}''=''google_maps_place_details''');
end
$migration$;

notify pgrst, 'reload schema';
commit;
