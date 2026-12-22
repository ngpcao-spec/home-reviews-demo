-- Install only in the existing isolated Helpeat-Test project.
do $$ begin
  if not exists(select from private.helpeat_test_identity where project_ref='jyymmmbzfdxyhocucarv') then
    raise exception 'Helpeat-Test is required';
  end if;
end $$;

create schema if not exists helpeat_storage_final;
revoke all on schema helpeat_storage_final from public,anon,authenticated;

create table helpeat_storage_final.rehearsal (
  service_day date primary key,
  base uuid not null,
  release uuid not null unique,
  cutoff timestamptz not null,
  midnight timestamptz not null,
  expected integer not null check(expected=1000)
);
create table helpeat_storage_final.preparation (
  step bigint generated always as identity primary key,
  at timestamptz not null,
  previously_staged integer not null,
  newly_staged integer not null,
  total integer not null,
  ready boolean not null
);
create table helpeat_storage_final.readback (
  checked_at timestamptz primary key,
  active uuid,
  french uuid,
  vietnamese uuid,
  previous_pin uuid,
  expected_objects integer,
  shared_objects integer,
  available boolean
);
create table helpeat_storage_final.probes (
  name text primary key,
  queued_at timestamptz not null,
  request bigint not null,
  status integer,
  completed_at timestamptz,
  snapshot uuid,
  returned uuid[],
  place_ids text[],
  simulated boolean,
  error text
);

do $$
declare base_id uuid; next_id uuid; day constant date:='2026-12-24';
declare definition text;
begin
  select release into strict base_id from helpeat_qualification_abcd.helpeat_outing_national_active;
  if base_id<>'a34226b0-c72b-4b78-a235-33f9d51c0bd3' or not helpeat_regional_storage.objects_present(base_id) then
    raise exception 'Unexpected Storage archive';
  end if;
  insert into helpeat_qualification_abcd.helpeat_outing_national_release
    (service_day,base,source_snapshot,cutoff,expected,preview,dictionary,compatibility)
  select day,id,'storage-final-unchanged-'||id,((day-1)+time '23:46') at time zone 'Asia/Ho_Chi_Minh',
    expected,false,dictionary,compatibility from helpeat_qualification_abcd.helpeat_outing_national_release
    where id=base_id returning id into strict next_id;
  insert into helpeat_storage_final.rehearsal values(day,base_id,next_id,
    ((day-1)+time '23:46') at time zone 'Asia/Ho_Chi_Minh',day::timestamp at time zone 'Asia/Ho_Chi_Minh',1000);

  -- The shadow switch must never contend on the original night's lock.
  definition:=pg_get_functiondef('helpeat_qualification_abcd.helpeat_outing_national_activate(timestamptz)'::regprocedure);
  definition:=replace(replace(definition,'helpeat_qualification_abcd.helpeat_outing_national_activate(',
    'helpeat_storage_final.activate_base('),'39724702','39724712');
  execute definition;
end $$;

create function helpeat_storage_final.stage(p_now timestamptz,p_limit integer default 500)
returns integer language plpgsql set search_path='' as $$
declare run helpeat_storage_final.rehearsal; before_count integer; added integer; complete boolean;
begin
  select * into strict run from helpeat_storage_final.rehearsal;
  if p_now<run.cutoff or p_now>=run.midnight or not pg_try_advisory_xact_lock(39724713) then return 0; end if;
  if (select release from helpeat_qualification_abcd.helpeat_outing_national_active) is distinct from run.base then return 0; end if;
  if exists(select from helpeat_regional_storage.releases where publication=run.release and ready) then return 0; end if;
  if not helpeat_regional_storage.objects_present(run.base) then raise exception 'Base fragments unavailable'; end if;

  update helpeat_qualification_abcd.helpeat_outing_national_release
  set captured=expected,sealed_at=coalesce(sealed_at,p_now),ready_at=coalesce(ready_at,p_now)
  where id=run.release and failure is null and published_at is null;
  insert into helpeat_regional_storage.releases(publication,compatibility,bucket)
    select run.release,compatibility,bucket from helpeat_regional_storage.releases where publication=run.base and ready
    on conflict do nothing;
  select count(*) into before_count from helpeat_regional_storage.entries where publication=run.release;
  insert into helpeat_regional_storage.entries
  select run.release,s.language,s.venue,s.index_sha,s.discovery_sha,s.detail_sha
  from helpeat_regional_storage.entries s where s.publication=run.base and not exists (
    select from helpeat_regional_storage.entries d where d.publication=run.release and d.language=s.language and d.venue=s.venue)
  order by s.language,s.venue limit greatest(1,least(p_limit,500));
  get diagnostics added=row_count;
  complete:=before_count+added=2*run.expected and helpeat_regional_storage.objects_present(run.release);
  if complete then
    update helpeat_regional_storage.releases set ready_at=p_now where publication=run.release;
  end if;
  insert into helpeat_storage_final.preparation(at,previously_staged,newly_staged,total,ready)
    values(p_now,before_count,added,before_count+added,complete);
  return added;
end;
$$;

create function helpeat_storage_final.read_after(p_now timestamptz)
returns void language plpgsql set search_path='' as $$
declare run helpeat_storage_final.rehearsal;
begin
  select * into strict run from helpeat_storage_final.rehearsal;
  if p_now<run.midnight or p_now>=run.midnight+interval '10 minutes' then return; end if;
  insert into helpeat_storage_final.readback
  with current_assets as (
    select index_sha sha from helpeat_regional_storage.entries where publication=run.release
    union select discovery_sha from helpeat_regional_storage.entries where publication=run.release
    union select detail_sha from helpeat_regional_storage.entries where publication=run.release
  ), previous_assets as (
    select index_sha sha from helpeat_regional_storage.entries where publication=run.base
    union select discovery_sha from helpeat_regional_storage.entries where publication=run.base
    union select detail_sha from helpeat_regional_storage.entries where publication=run.base
  )
  select p_now,(select release from helpeat_qualification_abcd.helpeat_outing_national_active),
    (public.helpeat_regional_storage_meta_shadow('fr',null,p_now,'[]','',array[]::uuid[],array[]::text[],array[]::text[],false)->>'publication')::uuid,
    (public.helpeat_regional_storage_meta_shadow('vi',null,p_now,'[]','',array[]::uuid[],array[]::text[],array[]::text[],false)->>'publication')::uuid,
    (public.helpeat_regional_storage_meta_shadow('vi',run.base,p_now,'[]','',array[]::uuid[],array[]::text[],array[]::text[],false)->>'publication')::uuid,
    (select count(*) from current_assets),(select count(*) from current_assets join previous_assets using(sha)),
    helpeat_regional_storage.objects_present(run.release);
end;
$$;

create function helpeat_storage_final.dispatch(p_now timestamptz,p_phase text)
returns integer language plpgsql set search_path='' as $$
declare run helpeat_storage_final.rehearsal; token text; job text; locale text; input jsonb; previous helpeat_storage_final.probes;
declare queued integer:=0;
begin
  select * into strict run from helpeat_storage_final.rehearsal;
  if p_phase='before' then
    if p_now<run.midnight-interval '5 minutes' or p_now>=run.midnight then return 0; end if;
  elsif p_phase='after' then
    if p_now<run.midnight or p_now>=run.midnight+interval '10 minutes' then return 0; end if;
  else return 0; end if;
  if not pg_try_advisory_xact_lock(39724714) then return 0; end if;
  select decrypted_secret into strict token from vault.decrypted_secrets where name='helpeat_storage_final_worker';
  if length(token)<32 then raise exception 'Qualification authorization missing'; end if;
  foreach job in array (case when p_phase='before' then array['before_vi'] else array['after_vi','after_fr','continuation_vi'] end) loop
    if exists(select from helpeat_storage_final.probes where name=job) then continue; end if;
    locale:=right(job,2);
    input:=jsonb_build_object('client','helpeat','action','search','mode','zone','zone','Hồ Chí Minh','party',2,
      'locale',locale,'moment','dinner','visitDateTime',run.service_day||'T19:00','wish',case when locale='fr' then 'Restaurant chaleureux' else 'Nhà hàng ấm cúng' end);
    if job='continuation_vi' then
      select * into previous from helpeat_storage_final.probes where name='before_vi' and status=200;
      if not found or cardinality(previous.returned)<1 or previous.snapshot is distinct from run.base then continue; end if;
      input:=input||jsonb_build_object('cataloguePublication',previous.snapshot,'seen',previous.returned,'seenPlaceIds',previous.place_ids);
    end if;
    insert into helpeat_storage_final.probes(name,queued_at,request)
    values(job,p_now,net.http_post(url:='https://jyymmmbzfdxyhocucarv.supabase.co/functions/v1/helpeat-storage-final-test',
      body:=input,headers:=jsonb_build_object('authorization','Bearer '||token,'content-type','application/json'),timeout_milliseconds:=23000));
    queued:=queued+1;
  end loop;
  return queued;
end;
$$;

create function helpeat_storage_final.collect(p_now timestamptz)
returns integer language plpgsql set search_path='' as $$
declare run helpeat_storage_final.rehearsal; moved integer;
begin
  select * into strict run from helpeat_storage_final.rehearsal;
  if p_now<run.midnight-interval '4 minutes' or p_now>=run.midnight+interval '15 minutes' then return 0; end if;
  with bodies as (
    select n.id,n.created,coalesce(n.status_code,0) status,n.headers,
      case when n.status_code=200 then n.content::jsonb else '{}'::jsonb end body
    from net._http_response n join helpeat_storage_final.probes p on p.request=n.id and p.status is null
  )
  update helpeat_storage_final.probes p set status=b.status,completed_at=b.created,
    snapshot=(b.body->>'cataloguePublication')::uuid,
    returned=array(select (x->>'id')::uuid from jsonb_array_elements(coalesce(b.body->'main','[]')||coalesce(b.body->'alternatives','[]')) x),
    place_ids=array(select distinct x->>'placeId' from jsonb_array_elements(coalesce(b.body->'main','[]')||coalesce(b.body->'alternatives','[]')) x
      where nullif(x->>'placeId','') is not null),
    simulated=coalesce(b.headers->>'x-helpeat-qualification','')='simulated-terra',
    error=case when b.status<>200 then 'test_read_http_'||b.status end
  from bodies b where p.request=b.id;
  get diagnostics moved=row_count;
  return moved;
end;
$$;

revoke all on all functions in schema helpeat_storage_final from public,anon,authenticated;
