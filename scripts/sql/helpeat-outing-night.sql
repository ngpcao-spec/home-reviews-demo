-- Candidate only. Render for the target lane with render-helpeat-outing-night.mjs.
create schema if not exists helpeat_nightly;
revoke all on schema helpeat_nightly from public,anon,authenticated,service_role;

create table helpeat_nightly.settings (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  source_ready boolean not null default false,
  bootstrap_expected integer check(bootstrap_expected>0),
  dictionary text,
  bucket text not null check(bucket ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  endpoint text not null check(endpoint ~ '^https://[a-z0-9]{20}\.supabase\.co/functions/v1/helpeat-outing-night-worker$'),
  secret_name text not null,
  fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
  global_source_stamp uuid,
  global_cursor uuid,
  dictionary_stamp uuid,
  draft uuid,
  batch_size integer not null default 8 check(batch_size between 1 and 8),
  byte_budget integer not null default 1400000 check(byte_budget between 50000 and 1400000),
  paused_until timestamptz,
  ticket uuid,
  ticket_until timestamptz,
  ticket_kind text,
  ticket_started boolean not null default false,
  dispatched_minute timestamptz,
  dispatched integer not null default 0,
  requests bigint not null default 0
);

-- One row per venue and producing transaction. A producer never competes
-- for the same journal row as another import or the night worker.
create table helpeat_nightly.dirty (
  venue uuid not null,
  mask integer not null check(mask between 1 and 15),
  stamp uuid not null default gen_random_uuid(),
  writer xid8 not null default pg_current_xact_id(),
  primary key(venue,writer)
);
create table helpeat_nightly.input_versions (
  material text primary key,
  body jsonb not null,
  captured_at timestamptz not null default statement_timestamp()
);
create index nightly_source_expiry on helpeat_nightly.input_versions(captured_at,material);
create table helpeat_nightly.pending (
  venue uuid primary key,
  material text references helpeat_nightly.input_versions,
  stamp uuid not null default gen_random_uuid()
);
create index nightly_pending_material on helpeat_nightly.pending(material);
create table helpeat_nightly.fragment_tasks (
  release uuid not null,
  id bigint generated always as identity,
  language text not null check(language in ('vi','fr')),
  kind text not null check(kind in ('index','discovery','detail')),
  tile text not null,
  versions bigint[] not null check(cardinality(versions) between 1 and 384),
  lease uuid,
  lease_until timestamptz,
  attempts integer not null default 0,
  done boolean not null default false,
  primary key(release,id)
);
create index nightly_fragments_pending on helpeat_nightly.fragment_tasks(release,id) where not done;
create table helpeat_nightly.routes (
  release uuid not null,
  language text not null,
  venue uuid not null,
  index_sha text,
  discovery_sha text,
  detail_sha text,
  primary key(release,language,venue)
);
create table helpeat_nightly.plan (
  release uuid primary key,
  pending_fragments integer not null check(pending_fragments>=0),
  entries_written integer not null default 0,
  cursor_language text,
  cursor_venue uuid
);

create function helpeat_nightly.night(p_at timestamptz)
returns date language sql immutable set search_path='' as $$
  select case when (p_at at time zone 'Asia/Ho_Chi_Minh')::time < time '06:00'
    then (p_at at time zone 'Asia/Ho_Chi_Minh')::date end
$$;

create function helpeat_nightly.mark(p_venue uuid,p_mask integer)
returns void language sql volatile security definer set search_path='' as $$
  insert into helpeat_nightly.dirty as d(venue,mask) values(p_venue,p_mask)
  on conflict(venue,writer) do update set mask=d.mask|excluded.mask
  where d.mask|excluded.mask<>d.mask
$$;

-- Shared by the source adapter and the synthetic fixture. The pending input
-- holds a content-addressed document even if the producer changes tomorrow.
create function helpeat_nightly.record_source(p_venue uuid,p_stamps uuid[],p_body jsonb)
returns boolean language plpgsql set search_path='' as $$
declare material text;
begin
  if p_body is not null and p_body#>>'{venue,id}' is distinct from p_venue::text then raise exception 'source identity mismatch'; end if;
  delete from helpeat_nightly.dirty where venue=p_venue and stamp=any(p_stamps);
  if not found then return false; end if;
  if p_body is not null then
    material:=__NATIONAL__.helpeat_outing_national_hash(p_body);
    insert into helpeat_nightly.input_versions(material,body) values(material,p_body) on conflict do nothing;
  end if;
  insert into helpeat_nightly.pending as p(venue,material) values(p_venue,material)
  on conflict(venue) do update set material=excluded.material,stamp=excluded.stamp
  where p.material is distinct from excluded.material;
  return true;
end;
$$;

create function helpeat_nightly.lease_fragment(p_release uuid,p_at timestamptz)
returns jsonb language plpgsql set search_path='' as $$
declare job helpeat_nightly.fragment_tasks;
declare payload jsonb;
declare token uuid:=gen_random_uuid();
declare body_bytes bigint;
declare split_at integer;
begin
  if helpeat_nightly.night(p_at) is null then return null; end if;
  select * into job from helpeat_nightly.fragment_tasks
  where release=p_release and not done and attempts<3 and (lease_until is null or lease_until<=p_at)
  order by id limit 1 for update skip locked;
  if not found then return null; end if;

  with bodies as materialized (
    select v.venue,case when job.kind='detail' then c.body||m.body||i.body||r.body||b.body else b.body end body
    from __NATIONAL__.helpeat_outing_national_version v
    join __NATIONAL__.helpeat_outing_national_blob b on b.key=v.parts->>(
      (case when job.kind='detail' then 'reports' else job.kind end)||(case when job.language='fr' then 'Fr' else 'Vi' end))
    left join __NATIONAL__.helpeat_outing_national_blob c on job.kind='detail' and c.key=v.parts->>'core'
    left join __NATIONAL__.helpeat_outing_national_blob m on job.kind='detail' and m.key=v.parts->>'menu'
    left join __NATIONAL__.helpeat_outing_national_blob i on job.kind='detail' and i.key=v.parts->>'images'
    left join __NATIONAL__.helpeat_outing_national_blob r on job.kind='detail' and r.key=v.parts->>'rating'
    where v.id=any(job.versions)
  ), measured as (
    select sum(octet_length(body::text)) bytes,count(body) complete from bodies
  ) select measured.bytes,case when measured.complete=cardinality(job.versions)
    and (measured.bytes<=1800000 or cardinality(job.versions)=1 and measured.bytes<=8000000)
    then (select jsonb_agg(jsonb_build_array(venue,body) order by venue) from bodies) end
  into body_bytes,payload from measured;
  if payload is null then
    if body_bytes>1800000 and cardinality(job.versions)>1 then
      split_at:=cardinality(job.versions)/2;
      update helpeat_nightly.fragment_tasks set versions=job.versions[1:split_at] where release=job.release and id=job.id;
      insert into helpeat_nightly.fragment_tasks(release,language,kind,tile,versions)
        values(job.release,job.language,job.kind,job.tile,job.versions[split_at+1:]);
      update helpeat_nightly.plan set pending_fragments=pending_fragments+1 where release=job.release;
      return null;
    end if;
    raise exception 'missing or oversized fragment input';
  end if;
  update helpeat_nightly.fragment_tasks set lease=token,lease_until=p_at+interval '2 minutes',attempts=attempts+1
    where release=job.release and id=job.id;
  return jsonb_build_object('id',job.id,'lease',token,'kind',job.kind,'rows',payload);
end;
$$;

create function helpeat_nightly.finish_fragment(p_release uuid,p_id bigint,p_lease uuid,p_assets jsonb,p_at timestamptz)
returns boolean language plpgsql set search_path='' as $$
declare job helpeat_nightly.fragment_tasks;
declare item record;
declare affected integer;
declare bucket_name text;
declare expected_ids uuid[];
declare received_ids uuid[];
begin
  select * into job from helpeat_nightly.fragment_tasks where release=p_release and id=p_id and lease=p_lease
    and not done and lease_until>p_at for update;
  if not found then return false; end if;
  if jsonb_typeof(p_assets)<>'array' or jsonb_array_length(p_assets) not between 1 and cardinality(job.versions) then
    raise exception 'invalid fragment completion';
  end if;
  select array_agg(venue order by venue) into expected_ids from __NATIONAL__.helpeat_outing_national_version where id=any(job.versions);
  select array_agg(id::uuid order by id::uuid) into received_ids from jsonb_array_elements(p_assets) x
    cross join lateral jsonb_array_elements_text(x->'ids') id;
  if expected_ids is distinct from received_ids then raise exception 'fragment membership mismatch'; end if;
  select bucket into strict bucket_name from __STORAGE__.releases where publication=p_release and not ready;
  for item in select * from jsonb_to_recordset(p_assets) x(sha text,expanded integer,compressed integer,ids uuid[]) loop
    if not exists(select from storage.objects o where o.bucket_id=bucket_name and o.name='v2/'||item.sha||'.gz'
      and o.metadata->>'size'=item.compressed::text) then raise exception 'missing Storage object'; end if;
    insert into __STORAGE__.assets values(item.sha,item.expanded,item.compressed) on conflict do nothing;
    if not exists(select from __STORAGE__.assets where sha=item.sha and json_bytes=item.expanded and gzip_bytes=item.compressed) then
      raise exception 'Storage size mismatch';
    end if;
    update helpeat_nightly.routes set
      index_sha=case when job.kind='index' then item.sha else index_sha end,
      discovery_sha=case when job.kind='discovery' then item.sha else discovery_sha end,
      detail_sha=case when job.kind='detail' then item.sha else detail_sha end
    where release=p_release and language=job.language and venue=any(item.ids);
    get diagnostics affected=row_count;
    if affected<>cardinality(item.ids) then raise exception 'missing fragment route'; end if;
    insert into __STORAGE__.chunks(publication,witness,metadata) values(p_release,
      __NATIONAL__.helpeat_outing_national_hash(jsonb_build_array('night-fragment',job.kind,job.language,job.tile,item.ids,item.sha)),
      jsonb_build_object('locale',job.language,'kind',job.kind,'tile',job.tile,'ids',item.ids,
        'asset',jsonb_build_object('sha',item.sha,'jsonBytes',item.expanded,'gzipBytes',item.compressed)))
    on conflict do nothing;
  end loop;
  update helpeat_nightly.fragment_tasks set done=true,lease=null,lease_until=null where release=p_release and id=p_id;
  update helpeat_nightly.plan set pending_fragments=pending_fragments-1 where release=p_release;
  return true;
end;
$$;

create function helpeat_nightly.seal_routes(p_release uuid,p_at timestamptz,p_limit integer default 1000)
returns integer language plpgsql set search_path='' as $$
declare progress helpeat_nightly.plan;
declare n integer;
declare last_route helpeat_nightly.routes;
declare expected integer;
begin
  if helpeat_nightly.night(p_at) is null then return 0; end if;
  select * into progress from helpeat_nightly.plan where release=p_release for update skip locked;
  if not found or progress.pending_fragments<>0 then return 0; end if;
  if not exists(select from __STORAGE__.releases where publication=p_release and not ready) then return 0; end if;
  with page as materialized (
    select * from helpeat_nightly.routes r where r.release=p_release
      and (progress.cursor_language is null or (r.language,r.venue)>(progress.cursor_language,progress.cursor_venue))
    order by r.language,r.venue limit greatest(1,least(p_limit,2000))
  ), copied as (
    insert into __STORAGE__.entries select * from page returning 1
  ) select count(*) into n from copied;
  if n>0 then
    select * into strict last_route from helpeat_nightly.routes r where r.release=p_release
      and (progress.cursor_language is null or (r.language,r.venue)>(progress.cursor_language,progress.cursor_venue))
    order by language,venue offset n-1 limit 1;
    update helpeat_nightly.plan set entries_written=entries_written+n,cursor_language=last_route.language,cursor_venue=last_route.venue
      where release=p_release;
  end if;
  select r.expected into strict expected from __NATIONAL__.helpeat_outing_national_release r where id=p_release;
  if progress.entries_written+n=2*expected and __STORAGE__.objects_present(p_release)
    and (select count(*) from __STORAGE__.entries where publication=p_release and language='fr')=expected
    and (select count(*) from __STORAGE__.entries where publication=p_release and language='vi')=expected then
    update __STORAGE__.releases set ready_at=p_at where publication=p_release;
  end if;
  return n;
end;
$$;

create function helpeat_nightly.publish(p_release uuid,p_at timestamptz)
returns uuid language plpgsql set search_path='' as $$
declare day date:=helpeat_nightly.night(p_at);
declare r __NATIONAL__.helpeat_outing_national_release;
declare predecessor uuid;
begin
  if day is null or not pg_try_advisory_xact_lock(__SWITCH_LOCK__) then return null; end if;
  if exists(select from __NATIONAL__.helpeat_outing_national_event where service_day=day) then return null; end if;
  select release into predecessor from __NATIONAL__.helpeat_outing_national_active;
  select n.* into r from __NATIONAL__.helpeat_outing_national_release n
    join __STORAGE__.releases m on m.publication=n.id and m.compatibility=n.compatibility and m.ready
    join helpeat_nightly.settings c on c.draft=n.id and c.enabled and (c.paused_until is null or c.paused_until<=p_at)
    where n.id=p_release and n.published_at is null and n.ready_at is not null and n.failure is null
      and n.base is not distinct from predecessor for update of n skip locked;
  if not found or not __STORAGE__.objects_present(p_release) then return null; end if;
  if (select count(*) from __STORAGE__.entries where publication=r.id and language='fr')<>r.expected
    or (select count(*) from __STORAGE__.entries where publication=r.id and language='vi')<>r.expected then return null; end if;

  update __NATIONAL__.helpeat_outing_national_member m set last_generation=r.generation from __NATIONAL__.helpeat_outing_national_work w
  where w.release=r.id and w.venue=m.venue and m.last_generation is null;
  insert into __NATIONAL__.helpeat_outing_national_member(venue,first_generation,version)
    select venue,r.generation,version from __NATIONAL__.helpeat_outing_national_work where release=r.id and not remove;
  update __NATIONAL__.helpeat_outing_national_release set superseded_at=p_at where id=predecessor;
  update __NATIONAL__.helpeat_outing_national_release set published_at=p_at,zones=(
    select coalesce(array_agg(distinct z order by z),'{}'::text[])
    from __NATIONAL__.helpeat_outing_national_member m join __NATIONAL__.helpeat_outing_national_version v on v.id=m.version
    cross join lateral unnest(v.zones) z where m.last_generation is null) where id=r.id;
  insert into __NATIONAL__.helpeat_outing_national_active as a(release) values(r.id) on conflict(singleton) do update set release=excluded.release;
  insert into __NATIONAL__.helpeat_outing_national_event values(day,p_at,r.id,'published',null);
  update helpeat_nightly.settings set draft=null where draft=r.id;
  return r.id;
end;
$$;

create function helpeat_nightly.freeze(p_at timestamptz)
returns uuid language plpgsql set search_path='' as $$
declare day date:=helpeat_nightly.night(p_at);
declare cfg helpeat_nightly.settings; base __NATIONAL__.helpeat_outing_national_release;
declare witness jsonb; delta integer; expected integer; draft_id uuid;
begin
  if day is null then return null; end if;
  select * into cfg from helpeat_nightly.settings for update skip locked;
  if not found or not cfg.enabled or cfg.paused_until>p_at or not cfg.source_ready or cfg.dictionary is null then return null; end if;
  if cfg.draft is not null then return cfg.draft; end if;
  if exists(select from __NATIONAL__.helpeat_outing_national_event where service_day=day and status='published') then return null; end if;
  select r.* into base from __NATIONAL__.helpeat_outing_national_active a join __NATIONAL__.helpeat_outing_national_release r on r.id=a.release;

  -- One MVCC statement chooses the immutable pointers and checks the capture
  -- barrier. Inputs arriving later stay pending, including a return to A.
  select case when exists(select from helpeat_nightly.dirty) or cfg.dictionary_stamp is not null
    or cfg.global_source_stamp is not null or __BOOTSTRAP_READY__ is distinct from true
    then null else coalesce(jsonb_agg(jsonb_build_object('venue',p.venue,'stamp',p.stamp,'material',p.material,
      'before',v.material) order by p.venue),'[]'::jsonb) end into witness
  from helpeat_nightly.pending p left join __NATIONAL__.helpeat_outing_national_member m on m.venue=p.venue and m.last_generation is null
  left join __NATIONAL__.helpeat_outing_national_version v on v.id=m.version;
  if witness is null then return null; end if;
  select coalesce(sum(case when x.before is null then 1 when x.material is null then -1 else 0 end),0),count(*)::int
  into expected,delta from jsonb_to_recordset(witness) x(venue uuid,material text,before text) where x.material is distinct from x.before;
  expected:=expected+coalesce(base.expected,0);
  if delta=0 and cfg.dictionary is not distinct from base.dictionary then
    delete from helpeat_nightly.pending p using jsonb_to_recordset(witness) x(venue uuid,stamp uuid)
      where p.venue=x.venue and p.stamp=x.stamp;
    return null;
  end if;
  if expected<1 or base.id is null and expected is distinct from cfg.bootstrap_expected then return null; end if;
  if base.id is not null and not exists(select from __STORAGE__.releases where publication=base.id and ready and bucket=cfg.bucket) then
    raise exception 'prepared Storage baseline required';
  end if;

  insert into __NATIONAL__.helpeat_outing_national_release
    (service_day,base,source_snapshot,cutoff,expected,preview,dictionary,compatibility,captured,sealed_at)
  values(day,base.id,'night:'||gen_random_uuid(),p_at,expected,false,cfg.dictionary,
    'outing-e-index-1:menu-v14-d-3:menu-v14-e-2:regional-1',expected,p_at) returning id into draft_id;
  insert into __NATIONAL__.helpeat_outing_national_work(release,venue,material,input,version,remove)
    select draft_id,x.venue,x.material,case when v.id is null then i.body end,v.id,x.material is null
    from jsonb_to_recordset(witness) x(venue uuid,material text,before text)
    left join helpeat_nightly.input_versions i on i.material=x.material
    left join __NATIONAL__.helpeat_outing_national_version v on v.venue=x.venue and v.material=x.material
    where x.material is distinct from x.before;
  delete from helpeat_nightly.pending p using jsonb_to_recordset(witness) x(venue uuid,stamp uuid)
    where p.venue=x.venue and p.stamp=x.stamp;
  update helpeat_nightly.settings set draft=draft_id where singleton;
  return draft_id;
end;
$$;

create function helpeat_nightly.tile(p_point point)
returns text language sql immutable set search_path='' as $$
  select coalesce(floor(p_point[0]*4)::integer::text||':'||floor(p_point[1]*4)::integer::text,'unlocated')
$$;

create function helpeat_nightly.component(p_parts jsonb,p_language text,p_kind text)
returns jsonb language sql immutable set search_path='' as $$
  select case when p_kind='detail' then jsonb_build_array(p_parts->'core',p_parts->'menu',p_parts->'images',p_parts->'rating',
    p_parts->(case when p_language='vi' then 'reportsVi' else 'reportsFr' end))
    else p_parts->(p_kind||case when p_language='vi' then 'Vi' else 'Fr' end) end
$$;

create function helpeat_nightly.plan_fragments(p_release uuid,p_at timestamptz)
returns integer language plpgsql set search_path='' as $$
declare r __NATIONAL__.helpeat_outing_national_release;
declare n integer;
begin
  if helpeat_nightly.night(p_at) is null then return 0; end if;
  select * into strict r from __NATIONAL__.helpeat_outing_national_release where id=p_release for update;
  if r.ready_at is null or r.failure is not null or r.published_at is not null then raise exception 'venue preparation incomplete'; end if;
  if exists(select from helpeat_nightly.plan where release=r.id) then return 0; end if;
  insert into __STORAGE__.releases(publication,compatibility,bucket)
    select r.id,r.compatibility,bucket from helpeat_nightly.settings;

  -- Materialize the remaining routes only during consolidation. SQL reuses
  -- the old grouping for affected fragments and copies unchanged digests.
  with work as materialized (
    select venue,version,remove from __NATIONAL__.helpeat_outing_national_work where release=r.id
  ), active as materialized (
    select m.venue,m.version,v.parts,helpeat_nightly.tile(v.location) tile
    from __NATIONAL__.helpeat_outing_national_member m join __NATIONAL__.helpeat_outing_national_version v on v.id=m.version
    where m.last_generation is null
  ), target as materialized (
    select a.* from active a where not exists(select from work w where w.venue=a.venue)
    union all select w.venue,w.version,v.parts,helpeat_nightly.tile(v.location) from work w
      join __NATIONAL__.helpeat_outing_national_version v on v.id=w.version where not w.remove
  ), changed as materialized (
    select w.venue,a.parts old_parts,t.parts new_parts,a.tile old_tile,t.tile new_tile
    from work w left join active a using(venue) left join target t using(venue)
  ), old_routes as materialized (
    select e.venue,e.language,k.kind,k.sha from __STORAGE__.entries e
    cross join lateral (values ('index',e.index_sha),('discovery',e.discovery_sha),('detail',e.detail_sha)) k(kind,sha)
    where e.publication=r.base
  ), affected as materialized (
    select distinct o.language,o.kind,o.sha from old_routes o join changed c using(venue)
    where c.old_tile is distinct from c.new_tile or c.new_parts is null or
      helpeat_nightly.component(c.old_parts,o.language,o.kind) is distinct from helpeat_nightly.component(c.new_parts,o.language,o.kind)
  ), planned_routes as materialized (
    select o.venue,o.language,o.kind,o.sha,t.version,t.tile,(a.sha is not null) rebuild
    from old_routes o join target t using(venue) join active old using(venue)
    left join affected a on (a.language,a.kind,a.sha)=(o.language,o.kind,o.sha)
    where t.tile=old.tile
  ), added as materialized (
    select t.*,row_number() over(partition by t.tile order by t.venue) as position from target t
    left join active a using(venue) where a.venue is null or a.tile<>t.tile
  ), rebuilds as (
    select language,kind,tile,array_agg(version order by venue) version_ids from planned_routes where rebuild
    group by language,kind,tile,sha
    union all
    select l.language,k.kind,a.tile,array_agg(a.version order by a.venue)
    from added a cross join (values('fr'),('vi')) l(language)
    cross join (values('index',384),('discovery',384),('detail',256)) k(kind,size)
    group by l.language,k.kind,a.tile,(a.position-1)/k.size
  ), copied as (
    insert into helpeat_nightly.routes(release,language,venue,index_sha,discovery_sha,detail_sha)
    select r.id,l.language,t.venue,
      max(o.sha) filter(where o.kind='index' and not o.rebuild),max(o.sha) filter(where o.kind='discovery' and not o.rebuild),
      max(o.sha) filter(where o.kind='detail' and not o.rebuild)
    from target t cross join (values('fr'),('vi')) l(language) left join planned_routes o on o.venue=t.venue and o.language=l.language
    group by l.language,t.venue returning 1
  ), tasks as (
    insert into helpeat_nightly.fragment_tasks(release,language,kind,tile,versions)
    select r.id,language,kind,tile,version_ids from rebuilds returning 1
  ) select (select count(*) from tasks) into n;
  if (select count(*) from helpeat_nightly.routes where release=r.id)<>2*r.expected then raise exception 'route count mismatch'; end if;
  insert into helpeat_nightly.plan(release,pending_fragments) values(r.id,n);
  return n;
end;
$$;

create function helpeat_nightly.room(p_at timestamptz)
returns boolean language sql stable set search_path='' as $$
  select not exists(select from pg_stat_activity a where a.datname=current_database() and a.pid<>pg_backend_pid()
    and a.state='active' and a.wait_event_type='Lock')
    and (select count(*) from pg_stat_activity a where a.datname=current_database() and a.state='active')<=10
    and not exists(select from cron.job_run_details j where j.jobid in (37,53) and j.start_time>p_at-interval '4 minutes'
      and j.runid>=(select runid-400 from cron.job_run_details order by runid desc limit 1)
      and j.status in ('starting','running','connecting','sending'))
$$;

create function helpeat_nightly.tick(p_at timestamptz)
returns text language plpgsql set search_path='' as $$
declare cfg helpeat_nightly.settings;
declare r __NATIONAL__.helpeat_outing_national_release;
declare phase text;
declare secret text;
declare token uuid;
declare deadline time;
declare minute timestamptz:=date_trunc('minute',p_at);
begin
  if helpeat_nightly.night(p_at) is null then return 'daylight'; end if;
  -- A bounded final minute leaves time for an already admitted worker.
  deadline:=(p_at at time zone 'Asia/Ho_Chi_Minh')::time;
  if deadline>=time '05:59:15' then return 'closing'; end if;
  select * into cfg from helpeat_nightly.settings for update skip locked;
  if not found or not cfg.enabled or not cfg.source_ready or cfg.paused_until>p_at then return 'paused'; end if;
  if cfg.ticket_until>p_at then return 'in_flight'; end if;
  if cfg.ticket is not null then
    update helpeat_nightly.settings set ticket=null,ticket_until=null,ticket_kind=null,ticket_started=false,
      paused_until=p_at+interval '1 minute',
      batch_size=case when cfg.ticket_kind='venues' then greatest(1,batch_size/2) else batch_size end,
      byte_budget=case when cfg.ticket_kind='venues' then greatest(50000,byte_budget/2) else byte_budget end
    where singleton and ticket=cfg.ticket;
    return 'expired_ticket';
  end if;
  if cfg.draft is null and cfg.global_source_stamp is null and cfg.dictionary_stamp is null and not exists(select from helpeat_nightly.dirty)
    and not exists(select from helpeat_nightly.pending) and cfg.dictionary is not distinct from (
      select n.dictionary from __NATIONAL__.helpeat_outing_national_active a join __NATIONAL__.helpeat_outing_national_release n on n.id=a.release)
    then return 'empty'; end if;
  if not helpeat_nightly.room(p_at) then return 'deferred_load'; end if;

  if cfg.draft is null then
    if exists(select from __NATIONAL__.helpeat_outing_national_event where service_day=helpeat_nightly.night(p_at)) then
      return 'cycle_published';
    end if;
    if cfg.global_source_stamp is not null or exists(select from helpeat_nightly.dirty) then
      perform helpeat_nightly.collect_source(64,p_at);
      return 'capture';
    end if;
    if cfg.dictionary_stamp is not null then phase:='dictionary';
    else
      cfg.draft:=helpeat_nightly.freeze(p_at);
      if cfg.draft is null then return 'no_material_or_waiting_source'; end if;
    end if;
  end if;
  if phase is null then
    select * into strict r from __NATIONAL__.helpeat_outing_national_release where id=cfg.draft;
    if r.failure is not null then return 'blocked'; end if;
  end if;
  if phase='dictionary' then null;
  elsif r.ready_at is null then
    if exists(select from __NATIONAL__.helpeat_outing_national_work w where w.release=r.id and not w.remove and w.version is null
      and w.attempts<3 and (w.lease_until is null or w.lease_until<=p_at)) then phase:='venues';
    elsif exists(select from __NATIONAL__.helpeat_outing_national_work w where w.release=r.id and not w.remove and w.version is null) then
      return case when exists(select from __NATIONAL__.helpeat_outing_national_work w where w.release=r.id and w.version is null
        and not w.remove and w.attempts>=3 and w.lease_until<=p_at) then 'blocked_venue' else 'waiting_venue' end;
    else
      perform __NATIONAL__.helpeat_outing_national_ready(r.id);
      return 'venues_ready';
    end if;
  elsif not exists(select from helpeat_nightly.plan p where p.release=r.id) then
    perform helpeat_nightly.plan_fragments(r.id,p_at);
    return 'planned';
  elsif exists(select from helpeat_nightly.fragment_tasks t where t.release=r.id and not t.done and t.attempts<3
      and (t.lease_until is null or t.lease_until<=p_at)) then phase:='fragment';
  elsif exists(select from helpeat_nightly.fragment_tasks t where t.release=r.id and not t.done) then
    return case when exists(select from helpeat_nightly.fragment_tasks t where t.release=r.id and not t.done
      and t.attempts>=3 and t.lease_until<=p_at) then 'blocked_fragment' else 'waiting_fragment' end;
  elsif not exists(select from __STORAGE__.releases where publication=r.id and ready) then
    perform helpeat_nightly.seal_routes(r.id,p_at,1000);
    return 'sealing';
  else
    return case when helpeat_nightly.publish(r.id,p_at) is null then 'waiting_validation' else 'published' end;
  end if;

  if cfg.dispatched_minute=minute and cfg.dispatched>=3 then return 'dispatch_limit'; end if;
  select decrypted_secret into strict secret from vault.decrypted_secrets where name=cfg.secret_name;
  if secret !~ '^[a-f0-9]{64}$' then raise exception 'missing nightly worker authorization'; end if;
  token:=gen_random_uuid();
  update helpeat_nightly.settings set ticket=token,ticket_until=p_at+interval '90 seconds',ticket_kind=phase,ticket_started=false,
    dispatched_minute=minute,dispatched=case when cfg.dispatched_minute=minute then cfg.dispatched+1 else 1 end,requests=requests+1
  where singleton;
  perform net.http_post(url:=cfg.endpoint,body:=jsonb_build_object('ticket',token),
    headers:=jsonb_build_object('authorization','Bearer '||secret,'content-type','application/json'),timeout_milliseconds:=45000);
  return phase;
end;
$$;

create function public.helpeat_night_authorize(p_fingerprint text,p_ticket uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg helpeat_nightly.settings;
declare at timestamptz:=statement_timestamp();
begin
  if helpeat_nightly.night(at) is null or not helpeat_nightly.room(at) then return null; end if;
  update helpeat_nightly.settings set ticket_started=true
  where enabled and ticket=p_ticket and not ticket_started and ticket_until>at and fingerprint=p_fingerprint
    and (paused_until is null or paused_until<=at) returning * into cfg;
  if not found then return null; end if;
  return jsonb_build_object('release',cfg.draft,'kind',cfg.ticket_kind,'bucket',cfg.bucket,'limit',cfg.batch_size,'bytes',cfg.byte_budget);
end;
$$;

create function public.helpeat_night_claim(p_release uuid,p_ticket uuid,p_limit int,p_bytes int)
returns jsonb language sql volatile security definer set search_path='' as $$
  select case when helpeat_nightly.night(statement_timestamp()) is not null and exists(select from helpeat_nightly.settings
    where enabled and draft=p_release and ticket=p_ticket and ticket_kind='venues' and ticket_started and ticket_until>statement_timestamp())
    then __CLAIM__(p_release,least(p_limit,8),least(p_bytes,1400000)) else '[]'::jsonb end
$$;

create function public.helpeat_night_proofs(p_ticket uuid,p_keys text[])
returns jsonb language sql stable security definer set search_path='' as $$
  select case when exists(select from helpeat_nightly.settings where enabled and ticket=p_ticket and ticket_kind='venues'
    and ticket_started and ticket_until>statement_timestamp()) then __PROOFS__(p_keys) else '{}'::jsonb end
$$;

create function public.helpeat_night_finish(p_release uuid,p_ticket uuid,p_results jsonb)
returns integer language sql volatile security definer set search_path='' as $$
  select case when exists(select from helpeat_nightly.settings where enabled and draft=p_release and ticket=p_ticket
    and ticket_kind='venues' and ticket_started and ticket_until>statement_timestamp())
    then __FINISH__(p_release,p_results) else 0 end
$$;

create function public.helpeat_night_fragment(p_release uuid,p_ticket uuid)
returns jsonb language sql volatile security definer set search_path='' as $$
  select case when helpeat_nightly.night(statement_timestamp()) is not null and exists(select from helpeat_nightly.settings
    where enabled and draft=p_release and ticket=p_ticket and ticket_kind='fragment' and ticket_started and ticket_until>statement_timestamp())
    then helpeat_nightly.lease_fragment(p_release,statement_timestamp()) end
$$;

create function public.helpeat_night_fragment_finish(p_release uuid,p_ticket uuid,p_id bigint,p_lease uuid,p_assets jsonb)
returns boolean language sql volatile security definer set search_path='' as $$
  select case when exists(select from helpeat_nightly.settings where enabled and draft=p_release and ticket=p_ticket
    and ticket_kind='fragment' and ticket_started and ticket_until>statement_timestamp())
    then helpeat_nightly.finish_fragment(p_release,p_id,p_lease,p_assets,statement_timestamp()) else false end
$$;

create function public.helpeat_night_dictionary(p_ticket uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('stamp',c.dictionary_stamp,'words',helpeat_nightly.source_dictionary())
  from helpeat_nightly.settings c where c.ticket=p_ticket and c.ticket_kind='dictionary' and c.ticket_started
    and c.ticket_until>statement_timestamp() and helpeat_nightly.night(statement_timestamp()) is not null
$$;

create function public.helpeat_night_dictionary_finish(p_ticket uuid,p_stamp uuid,p_terms jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform 1 from helpeat_nightly.settings where enabled and ticket=p_ticket and ticket_kind='dictionary'
    and ticket_started and ticket_until>statement_timestamp() and dictionary_stamp=p_stamp for update;
  if not found then return false; end if;
  update helpeat_nightly.settings set dictionary=__NATIONAL__.helpeat_outing_national_put_lex(p_terms),dictionary_stamp=null
  where singleton and ticket=p_ticket and dictionary_stamp=p_stamp;
  return true;
end;
$$;

create function public.helpeat_night_complete(p_ticket uuid,p_ms numeric,p_heap bigint,p_ok boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  update helpeat_nightly.settings set ticket=null,ticket_until=null,ticket_started=false,ticket_kind=null,
    batch_size=case when ticket_kind='venues' and (p_ms>700 or p_heap>128*1048576 or not p_ok) then greatest(1,batch_size/2)
      when ticket_kind='venues' and p_ms<300 and p_heap<96*1048576 and p_ok then least(8,batch_size+1) else batch_size end,
    byte_budget=case when ticket_kind='venues' and (p_ms>700 or p_heap>128*1048576 or not p_ok) then greatest(50000,byte_budget/2)
      when ticket_kind='venues' and p_ms<300 and p_heap<96*1048576 and p_ok then least(1400000,byte_budget+100000) else byte_budget end,
    paused_until=case when not p_ok then greatest(paused_until,statement_timestamp()+interval '2 minutes') else paused_until end
  where ticket=p_ticket and ticket_started;
  return found;
end;
$$;

create function public.helpeat_night_nudge()
returns text language sql volatile security definer set search_path='' as $$
  select helpeat_nightly.tick(statement_timestamp())
$$;

-- Operator recovery needs a paused producer and no outstanding admission.
-- A failed draft never changes the active or pinned publications.
create function helpeat_nightly.abandon(p_release uuid)
returns boolean language plpgsql set search_path='' as $$
begin
  perform 1 from helpeat_nightly.settings where not enabled and draft=p_release
    and (ticket_until is null or ticket_until<=statement_timestamp()) for update;
  if not found then return false; end if;
  update __NATIONAL__.helpeat_outing_national_release set failure='nightly_abandoned'
    where id=p_release and published_at is null;
  if not found then return false; end if;
  insert into helpeat_nightly.pending(venue,material)
    select venue,material from __NATIONAL__.helpeat_outing_national_work where release=p_release
    on conflict(venue) do nothing;
  update helpeat_nightly.settings set draft=null,ticket=null,ticket_until=null,ticket_kind=null,ticket_started=false where draft=p_release;
  return true;
end;
$$;

create function helpeat_nightly.prune_staging(p_limit int default 200)
returns jsonb language plpgsql set search_path='' as $$
declare limit_rows int:=greatest(1,least(500,p_limit));
declare raw_count integer;
declare route_count integer;
declare task_count integer;
declare plan_count integer;
begin
  delete from helpeat_nightly.input_versions i where i.material in (
    select a.material from helpeat_nightly.input_versions a where a.captured_at<statement_timestamp()-interval '2 days'
      and not exists(select from helpeat_nightly.pending p where p.material=a.material)
      and not exists(select from helpeat_nightly.settings c join __NATIONAL__.helpeat_outing_national_work w on w.release=c.draft
        where w.material=a.material) order by a.captured_at,a.material limit limit_rows
  );
  get diagnostics raw_count=row_count;
  delete from helpeat_nightly.routes r where (r.release,r.language,r.venue) in (
    select x.release,x.language,x.venue from helpeat_nightly.routes x
    where not exists(select from helpeat_nightly.settings c where c.draft=x.release)
    order by x.release,x.language,x.venue limit limit_rows
  );
  get diagnostics route_count=row_count;
  delete from helpeat_nightly.fragment_tasks t where (t.release,t.id) in (
    select x.release,x.id from helpeat_nightly.fragment_tasks x
    where not exists(select from helpeat_nightly.settings c where c.draft=x.release)
    order by x.release,x.id limit limit_rows
  );
  get diagnostics task_count=row_count;
  delete from helpeat_nightly.plan p where p.release in (
    select x.release from helpeat_nightly.plan x where not exists(select from helpeat_nightly.settings c where c.draft=x.release)
    order by x.release limit limit_rows
  );
  get diagnostics plan_count=row_count;
  return jsonb_build_object('input',raw_count,'routes',route_count,'tasks',task_count,'plans',plan_count);
end;
$$;

revoke all on all functions in schema helpeat_nightly from public,anon,authenticated,service_role;
revoke all on function public.helpeat_night_authorize(text,uuid),public.helpeat_night_claim(uuid,uuid,int,int),
  public.helpeat_night_proofs(uuid,text[]),public.helpeat_night_finish(uuid,uuid,jsonb),
  public.helpeat_night_fragment(uuid,uuid),public.helpeat_night_fragment_finish(uuid,uuid,bigint,uuid,jsonb),
  public.helpeat_night_dictionary(uuid),public.helpeat_night_dictionary_finish(uuid,uuid,jsonb),
  public.helpeat_night_complete(uuid,numeric,bigint,boolean),public.helpeat_night_nudge() from public,anon,authenticated;
grant execute on function public.helpeat_night_authorize(text,uuid),public.helpeat_night_claim(uuid,uuid,int,int),
  public.helpeat_night_proofs(uuid,text[]),public.helpeat_night_finish(uuid,uuid,jsonb),
  public.helpeat_night_fragment(uuid,uuid),public.helpeat_night_fragment_finish(uuid,uuid,bigint,uuid,jsonb),
  public.helpeat_night_dictionary(uuid),public.helpeat_night_dictionary_finish(uuid,uuid,jsonb),
  public.helpeat_night_complete(uuid,numeric,bigint,boolean),public.helpeat_night_nudge() to service_role;
