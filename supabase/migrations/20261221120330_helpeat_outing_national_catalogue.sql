-- Outing-only data. Existing source relations, projections and Cron jobs
-- are read by the independent capture client and are never changed here.
begin;

create table private.helpeat_outing_national_blob (
  key text primary key,
  body jsonb not null
);
create table private.helpeat_outing_national_lexicon (
  key text primary key,
  retiring boolean not null default false
);
create table private.helpeat_outing_national_term (
  lexicon text not null references private.helpeat_outing_national_lexicon on delete cascade,
  language text not null,
  kind smallint not null,
  ordinal integer not null,
  plain text not null,
  alternate text not null,
  first_word text generated always as (split_part(plain,' ',1)) stored,
  alternate_word text generated always as (split_part(alternate,' ',1)) stored,
  len int not null,
  key text not null,
  label text not null,
  primary key(lexicon,language,kind,ordinal)
);
create index outing_national_term_first on private.helpeat_outing_national_term(first_word);
create index outing_national_category_alternate on private.helpeat_outing_national_term(alternate_word) where kind=4;

create table private.helpeat_outing_national_version (
  id bigint generated always as identity primary key,
  venue uuid not null,
  material text not null,
  organization uuid not null,
  place_id text,
  scope text not null,
  dishes uuid[] not null,
  labels jsonb not null,
  location point,
  regions text[] not null,
  zones text[] not null,
  parts jsonb not null,
  lexicon text not null references private.helpeat_outing_national_lexicon,
  unique(venue,material)
);
create index outing_national_location on private.helpeat_outing_national_version using gist(location);
create index outing_national_regions on private.helpeat_outing_national_version using gin(regions);
create index outing_national_lex_venue on private.helpeat_outing_national_version(lexicon,venue,id);

create table private.helpeat_outing_national_release (
  id uuid primary key default gen_random_uuid(),
  generation bigint generated always as identity unique,
  service_day date not null,
  base uuid,
  source_snapshot text not null,
  cutoff timestamptz not null,
  expected integer not null check(expected>0),
  preview boolean not null,
  dictionary text not null references private.helpeat_outing_national_lexicon,
  compatibility text not null check(compatibility='outing-e-index-1:menu-v14-d-3:menu-v14-e-2:regional-1'),
  cursor_id uuid,
  captured integer not null default 0,
  sealed_at timestamptz,
  ready_at timestamptz,
  published_at timestamptz,
  superseded_at timestamptz,
  failure text,
  zones text[]
);
create unique index outing_national_one_release on private.helpeat_outing_national_release(service_day)
  where not preview and failure is null;
create index outing_national_published on private.helpeat_outing_national_release(published_at desc)
  where published_at is not null;

create table private.helpeat_outing_national_active (
  singleton boolean primary key default true check(singleton),
  release uuid not null references private.helpeat_outing_national_release
);
create table private.helpeat_outing_national_event (
  service_day date primary key,
  attempted_at timestamptz not null,
  active uuid,
  status text not null check(status in ('published','kept_previous')),
  reason text
);
create table private.helpeat_outing_national_member (
  venue uuid not null,
  first_generation bigint not null,
  last_generation bigint,
  version bigint not null references private.helpeat_outing_national_version,
  primary key(venue,first_generation),
  check(last_generation>first_generation)
);
create unique index outing_national_current_venue on private.helpeat_outing_national_member(venue) where last_generation is null;
create index outing_national_member_version on private.helpeat_outing_national_member(version,first_generation,last_generation);
create index outing_national_member_expired on private.helpeat_outing_national_member(last_generation) where last_generation is not null;

create table private.helpeat_outing_national_work (
  release uuid not null references private.helpeat_outing_national_release on delete cascade,
  venue uuid not null,
  material text,
  input jsonb,
  version bigint references private.helpeat_outing_national_version,
  remove boolean not null default false,
  attempts int not null default 0,
  lease uuid,
  lease_until timestamptz,
  primary key(release,venue)
);
create index outing_national_unfinished on private.helpeat_outing_national_work(release,venue)
  where version is null and not remove;
create table private.helpeat_outing_national_withdrawn (venue uuid primary key);

-- A prepared D proof can be reused even when another component changed.
create table private.helpeat_outing_national_proof (
  key text primary key,
  blob text not null references private.helpeat_outing_national_blob
);
create table private.helpeat_outing_national_source_stamp (
  venue uuid primary key,
  witness text not null,
  material text not null
);
create table private.helpeat_outing_national_blob_ref (
  version bigint not null references private.helpeat_outing_national_version on delete cascade,
  blob text not null references private.helpeat_outing_national_blob,
  primary key(version,blob)
);
create index outing_national_blob_refs on private.helpeat_outing_national_blob_ref(blob);
create index outing_national_work_prepared on private.helpeat_outing_national_work(version);
create index outing_national_proof_blob on private.helpeat_outing_national_proof(blob);

do $$
declare name text;
begin
  foreach name in array array['blob','lexicon','term','version','release','active','event','member','work','withdrawn','proof','source_stamp','blob_ref'] loop
    execute format('alter table private.%I enable row level security','helpeat_outing_national_'||name);
    execute format('revoke all on private.%I from public,anon,authenticated,service_role','helpeat_outing_national_'||name);
  end loop;
end;
$$;

create function private.helpeat_outing_national_hash(p_value jsonb)
returns text language sql immutable set search_path='' as $$
  select encode(sha256(convert_to(p_value::text,'UTF8')),'hex')
$$;
create function private.helpeat_outing_national_put_blob(p_value jsonb)
returns text language plpgsql set search_path='' as $$
declare fingerprint text := private.helpeat_outing_national_hash(p_value);
begin
  if p_value is null then raise exception 'Missing catalogue component'; end if;
  insert into private.helpeat_outing_national_blob(key,body) values(fingerprint,p_value) on conflict do nothing;
  return fingerprint;
end;
$$;
create function private.helpeat_outing_national_put_lex(p_terms jsonb)
returns text language plpgsql set search_path='' as $$
declare fingerprint text := private.helpeat_outing_national_hash(p_terms);
declare needs_terms boolean;
begin
  insert into private.helpeat_outing_national_lexicon(key) values(fingerprint) on conflict do nothing;
  needs_terms:=found;
  if not needs_terms then
    select retiring into needs_terms from private.helpeat_outing_national_lexicon where key=fingerprint for key share;
    if not found then
      -- A bounded purge retired the last postings before the lock could be
      -- obtained. Recreate the same immutable lexicon in this transaction.
      insert into private.helpeat_outing_national_lexicon(key) values(fingerprint) on conflict do nothing;
      needs_terms:=true;
    end if;
  end if;
  if needs_terms then
    insert into private.helpeat_outing_national_term(lexicon,language,kind,ordinal,plain,alternate,len,key,label)
    select fingerprint,t.language,t.kind,t.ordinal,t.plain,t.alternate,t.len,t.key,t.label
    from jsonb_to_recordset(p_terms) t(language text,kind smallint,ordinal int,plain text,alternate text,len int,key text,label text)
    on conflict do nothing;
    update private.helpeat_outing_national_lexicon set retiring=false where key=fingerprint and retiring;
  end if;
  return fingerprint;
end;
$$;

create function private.helpeat_outing_national_begin(p_day date,p_cutoff timestamptz,p_snapshot text,
  p_expected int,p_dictionary jsonb,p_preview boolean default false)
returns uuid language plpgsql set search_path='' as $$
declare new_id uuid;
begin
  -- The test runner can simulate time in an isolated database. A real
  -- cutoff is enforced by the capture client's read-only source snapshot.
  if p_snapshot is null or p_snapshot='' or p_expected<=0
    or not p_preview and (
      p_cutoff < (p_day::timestamp at time zone 'Asia/Ho_Chi_Minh')-interval '14 minutes'
      or p_cutoff >= (p_day::timestamp at time zone 'Asia/Ho_Chi_Minh')-interval '13 minutes')
  then raise exception 'Invalid source snapshot'; end if;
  insert into private.helpeat_outing_national_release(service_day,base,source_snapshot,cutoff,expected,preview,dictionary,compatibility)
  values(p_day,(select release from private.helpeat_outing_national_active),p_snapshot,p_cutoff,p_expected,p_preview,
    private.helpeat_outing_national_put_lex(p_dictionary),'outing-e-index-1:menu-v14-d-3:menu-v14-e-2:regional-1')
  returning id into new_id;
  return new_id;
end;
$$;

-- Capture ordered pages. The row's material digest excludes the source
-- cursor, timestamps of collection and version-counter housekeeping.
create function private.helpeat_outing_national_capture_page(p_release uuid,p_snapshot text,p_rows jsonb)
returns int language plpgsql set search_path='' as $$
declare
  r private.helpeat_outing_national_release;
  last_id uuid;
  n int := jsonb_array_length(p_rows);
begin
  select * into strict r from private.helpeat_outing_national_release where id=p_release for update;
  if r.source_snapshot<>p_snapshot or r.sealed_at is not null or r.failure is not null or n is null or n<1 or n>500
    or r.captured+n>r.expected then raise exception 'Invalid catalogue page'; end if;
  if exists (
    select from (select (v->>'id')::uuid id, lag((v->>'id')::uuid) over(order by ordinal) previous
      from jsonb_array_elements(p_rows) with ordinality t(v,ordinal)) p
    where id is null or id<=coalesce(previous,r.cursor_id)
  ) then raise exception 'Capture must progress in venue order'; end if;
  last_id := (p_rows->(n-1)->>'id')::uuid;
  if exists (
    select from jsonb_array_elements(p_rows) t(v)
    left join private.helpeat_outing_national_member m on m.venue=(v->>'id')::uuid and m.last_generation is null
    left join private.helpeat_outing_national_version cur on cur.id=m.version
    where (v->>'material') is null or (v->>'material') !~ '^[0-9a-f]{64}$'
      or (v->'data' is null and cur.material is distinct from v->>'material' and not exists(
        select from private.helpeat_outing_national_version old where old.venue=(v->>'id')::uuid
          and old.material=v->>'material'))
      or (v->'data' is not null and (private.helpeat_outing_national_hash(v->'data') is distinct from v->>'material'
        or v#>>'{data,venue,id}' is distinct from v->>'id'))
  ) then raise exception 'Unknown or conflicting material version'; end if;
  if r.base is distinct from (select release from private.helpeat_outing_national_active) then
    raise exception 'Publication base moved';
  end if;
  insert into private.helpeat_outing_national_work(release,venue,material,input,version,remove)
  with incoming as materialized (
    select (v->>'id')::uuid id,v->>'material' material,v->'data' data from jsonb_array_elements(p_rows) t(v)
  ), current_page as materialized (
    select m.venue,v.material from private.helpeat_outing_national_member m
    join private.helpeat_outing_national_version v on v.id=m.version
    where m.last_generation is null and (r.cursor_id is null or m.venue>r.cursor_id) and m.venue<=last_id
  )
  select p_release,coalesce(i.id,c.venue),i.material,case when saved.id is null then i.data end,saved.id,i.id is null
  from incoming i full join current_page c on c.venue=i.id
  left join private.helpeat_outing_national_version saved on saved.venue=i.id and saved.material=i.material
  where i.material is distinct from c.material;
  update private.helpeat_outing_national_release set cursor_id=last_id,captured=captured+n where id=p_release;
  return n;
end;
$$;

create function private.helpeat_outing_national_seal(p_release uuid,p_snapshot text)
returns void language plpgsql set search_path='' as $$
declare r private.helpeat_outing_national_release;
begin
  select * into strict r from private.helpeat_outing_national_release where id=p_release for update;
  if r.captured<>r.expected or r.source_snapshot<>p_snapshot or r.sealed_at is not null or r.failure is not null
    or r.base is distinct from (select release from private.helpeat_outing_national_active)
  then raise exception 'Incomplete or superseded catalogue capture'; end if;
  insert into private.helpeat_outing_national_work(release,venue,remove)
  select p_release,venue,true from private.helpeat_outing_national_member
  where last_generation is null and venue>r.cursor_id;
  update private.helpeat_outing_national_release set sealed_at=statement_timestamp() where id=p_release;
end;
$$;

create function public.helpeat_outing_national_claim(p_release uuid,p_limit int default 8,p_bytes int default 1400000)
returns jsonb language plpgsql security definer set search_path='' as $$
declare token uuid:=gen_random_uuid();
declare claimed jsonb;
begin
  if not exists(select from private.helpeat_outing_national_release where id=p_release
    and sealed_at is not null and ready_at is null and failure is null) then return '[]'::jsonb; end if;
  with first_rows as materialized (
      select venue,octet_length(input::text) bytes
      from private.helpeat_outing_national_work
      where release=p_release and version is null and not remove and attempts<3
        and (lease_until is null or lease_until<=statement_timestamp())
      order by venue limit greatest(1,least(p_limit,24)) for update skip locked
    ), fitted as (
      select venue,row_number() over(order by venue) n,sum(bytes) over(order by venue) total from first_rows
    ), taken as (
      update private.helpeat_outing_national_work w
      set attempts=w.attempts+1,lease=token,lease_until=statement_timestamp()+interval '2 minutes'
      from fitted f where w.release=p_release and w.venue=f.venue
        and (f.n=1 or f.total<=greatest(1,least(p_bytes,4000000)))
      returning w.venue,w.lease,w.input,w.attempts
    )
    select coalesce(jsonb_agg(to_jsonb(taken) order by venue),'[]'::jsonb) into claimed from taken;
  return claimed;
end;
$$;

create function public.helpeat_outing_national_proofs(p_keys text[])
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(p.key,b.body),'{}'::jsonb)
  from private.helpeat_outing_national_proof p join private.helpeat_outing_national_blob b on b.key=p.blob
  where p.key=any(p_keys) and cardinality(p_keys)<=72
$$;

create function private.helpeat_outing_national_store_version(p_venue uuid,p_hash text,p_data jsonb,p_proof_key text,
  p_rank_vi_key text default null,p_rank_fr_key text default null)
returns bigint language plpgsql set search_path='' as $$
declare built bigint;
declare sections jsonb;
declare catalog_lexicon text;
declare lat double precision := (p_data->>'latitude')::double precision;
declare lon double precision := (p_data->>'longitude')::double precision;
begin
  select id into built from private.helpeat_outing_national_version where venue=p_venue and material=p_hash;
  if found then return built; end if;
  if (p_data->>'venue')::uuid is distinct from p_venue
    or not ((p_data->'parts') ?& array['core','menu','images','rating','reportsVi','reportsFr','proof','indexVi','indexFr'])
    or (p_data#>>'{parts,indexVi,venue,id}')::uuid is distinct from p_venue
    or (p_data#>>'{parts,indexFr,venue,id}')::uuid is distinct from p_venue
    or jsonb_typeof(p_data#>'{parts,indexVi,rank}') is distinct from 'object'
    or jsonb_typeof(p_data#>'{parts,indexFr,rank}') is distinct from 'object'
  then raise exception 'Incomplete bilingual venue'; end if;
  select jsonb_object_agg(p.key,private.helpeat_outing_national_put_blob(p.value))
    into sections from jsonb_each(p_data->'parts') p;
  if p_proof_key is not null then
    insert into private.helpeat_outing_national_proof(key,blob) values(p_proof_key,sections->>'proof') on conflict do nothing;
  end if;
  if p_rank_vi_key is not null and p_rank_fr_key is not null then
    sections:=sections||jsonb_build_object(
      'rankVi',private.helpeat_outing_national_put_blob(p_data#>'{parts,indexVi,rank}'),
      'rankFr',private.helpeat_outing_national_put_blob(p_data#>'{parts,indexFr,rank}'));
    insert into private.helpeat_outing_national_proof(key,blob)
    values(p_rank_vi_key,sections->>'rankVi'),(p_rank_fr_key,sections->>'rankFr') on conflict do nothing;
  end if;
  catalog_lexicon := private.helpeat_outing_national_put_lex(p_data->'terms');
  insert into private.helpeat_outing_national_version(venue,material,organization,place_id,scope,dishes,labels,
    location,regions,zones,parts,lexicon)
  values(p_venue,p_hash,(p_data->>'organization')::uuid,p_data->>'place_id',p_data->>'scope',
    array(select value::uuid from jsonb_array_elements_text(p_data->'dishes')
      union select key::uuid from jsonb_object_keys(p_data->'labels') as k(key)),p_data->'labels',
    case when lat between -90 and 90 and lon between -180 and 180 then point(lon,lat) end,
    array(select jsonb_array_elements_text(p_data->'regions')),array(select jsonb_array_elements_text(p_data->'zones')),
    sections,catalog_lexicon)
  on conflict(venue,material) do nothing returning id into built;
  if not found then select id into strict built from private.helpeat_outing_national_version where venue=p_venue and material=p_hash; end if;
  insert into private.helpeat_outing_national_blob_ref(version,blob)
  select distinct built,b.value from jsonb_each_text(sections) b on conflict do nothing;
  return built;
end;
$$;

create function public.helpeat_outing_national_finish(p_release uuid,p_results jsonb)
returns int language plpgsql security definer set search_path='' as $$
declare r record;
declare job private.helpeat_outing_national_work;
declare saved bigint;
declare completed int:=0;
begin
  if jsonb_array_length(p_results)>24 then raise exception 'Catalogue completion batch is too large'; end if;
  for r in select * from jsonb_to_recordset(p_results) x(venue uuid,lease uuid,output jsonb,proof_key text,rank_vi_key text,rank_fr_key text)
    order by venue loop
    select * into job from private.helpeat_outing_national_work where release=p_release and venue=r.venue
      and lease=r.lease and lease_until>statement_timestamp() and version is null and not remove for update;
    if not found then continue; end if;
    saved := private.helpeat_outing_national_store_version(job.venue,job.material,r.output,r.proof_key,r.rank_vi_key,r.rank_fr_key);
    update private.helpeat_outing_national_work set version=saved,input=null,lease_until=null
    where release=p_release and venue=r.venue;
    completed:=completed+1;
  end loop;
  return completed;
end;
$$;

create function private.helpeat_outing_national_ready(p_release uuid)
returns boolean language plpgsql set search_path='' as $$
begin
  update private.helpeat_outing_national_release r set ready_at=clock_timestamp()
  where r.id=p_release and r.sealed_at is not null and r.ready_at is null and r.failure is null
    and not exists(select from private.helpeat_outing_national_work w
      where w.release=r.id and w.version is null and not w.remove);
  return found;
end;
$$;

create function private.helpeat_outing_national_activate(p_now timestamptz)
returns uuid language plpgsql set search_path='' as $$
declare
  day date := (p_now at time zone 'Asia/Ho_Chi_Minh')::date;
  midnight timestamptz := day::timestamp at time zone 'Asia/Ho_Chi_Minh';
  r private.helpeat_outing_national_release;
  predecessor uuid;
begin
  if p_now>=midnight+interval '1 minute' then return null; end if;
  -- A fixed advisory lock serializes this publication only. Imports and
  -- catalogue readers never request it.
  if not pg_try_advisory_xact_lock(39724702) then return null; end if;
  select release into predecessor from private.helpeat_outing_national_active;
  if exists(select from private.helpeat_outing_national_event where service_day=day) then return null; end if;
  select * into r from private.helpeat_outing_national_release
  where service_day=day and not preview and ready_at<midnight and published_at is null
    and failure is null and base is not distinct from predecessor for update skip locked;
  if not found then
    update private.helpeat_outing_national_release set failure='incomplete_at_midnight' where id in (
      select id from private.helpeat_outing_national_release where service_day=day and not preview
        and published_at is null and failure is null for update skip locked);
    insert into private.helpeat_outing_national_event values(day,p_now,predecessor,'kept_previous',
      case when exists(select from private.helpeat_outing_national_release where service_day=day and not preview)
      then 'incomplete_at_midnight' else 'no_capture' end);
    raise log 'HELPEAT_OUTING_NATIONAL_PUBLICATION kept_previous service_day=%', day;
    return null;
  end if;
  update private.helpeat_outing_national_member m set last_generation=r.generation
  from private.helpeat_outing_national_work w
  where w.release=r.id and w.venue=m.venue and m.last_generation is null;
  insert into private.helpeat_outing_national_member(venue,first_generation,version)
  select venue,r.generation,version from private.helpeat_outing_national_work where release=r.id and not remove;
  update private.helpeat_outing_national_release set superseded_at=p_now where id=predecessor;
  update private.helpeat_outing_national_release set published_at=p_now,zones=(
    select coalesce(array_agg(distinct z order by z),'{}'::text[])
    from private.helpeat_outing_national_member m join private.helpeat_outing_national_version v on v.id=m.version
    cross join lateral unnest(v.zones) z where m.last_generation is null
  ) where id=r.id;
  insert into private.helpeat_outing_national_active as a(release) values(r.id)
  on conflict(singleton) do update set release=excluded.release;
  insert into private.helpeat_outing_national_event values(day,p_now,r.id,'published',null);
  return r.id;
end;
$$;

create function private.helpeat_outing_national_generation(p_pin uuid,p_started_at timestamptz)
returns private.helpeat_outing_national_release language sql stable set search_path='' as $$
  select r from private.helpeat_outing_national_release r
  where r.published_at<=coalesce(p_started_at,statement_timestamp()) and (p_pin is null or r.id=p_pin)
    and (r.superseded_at is null or r.superseded_at>statement_timestamp()-interval '24 hours')
  order by r.published_at desc limit 1
$$;

-- Identity and explicit dish suppressions only. Ordinary projection changes
-- never participate in a search or a result's revalidation.
create function private.helpeat_outing_national_guard(p_version bigint)
returns jsonb language sql stable set search_path='' as $$
  with matched as (
    select v.*, e.active is distinct from true or e.organization_id is distinct from v.organization
      or e.place_id is distinct from v.place_id or w.venue is not null as denied
    from private.helpeat_outing_national_version v
    left join public.establishments e on e.id=v.venue left join private.helpeat_outing_national_withdrawn w on w.venue=v.venue
    where v.id=p_version
  ), invalid as materialized (
    select m.labels->a.dish_id::text labels
    from matched m join private.restaurant_dishes a on a.scope=m.scope and a.dish_id=any(m.dishes)
    where a.origin='manual' and not a.enabled
  )
  select jsonb_build_object('denied',m.denied or exists(select from invalid where labels is null),
    'masked',coalesce((select jsonb_agg(distinct l.value order by l.value)
      from invalid cross join lateral jsonb_array_elements_text(labels) l(value)),'[]'::jsonb))
    from matched m
$$;

create function public.helpeat_outing_national_index(p_language text,p_pin uuid,p_started_at timestamptz,
  p_boxes jsonb,p_zone text,p_seen uuid[],p_words text[],p_texts text[],p_discovery boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r private.helpeat_outing_national_release:=private.helpeat_outing_national_generation(p_pin,
  case when p_pin is null then p_started_at end);
declare started timestamptz:=clock_timestamp();
declare response jsonb;
begin
  if r.id is null or p_language not in ('fr','vi') or jsonb_array_length(p_boxes)>2 or cardinality(p_seen)>300
    or cardinality(p_words)>500 or cardinality(p_texts)>500 then return null; end if;
  with spatial as materialized (
    select v.id from jsonb_array_elements(p_boxes) b
    join private.helpeat_outing_national_version v on v.location <@ box(
      point((b->>0)::float,(b->>1)::float),point((b->>2)::float,(b->>3)::float))
    union
    select v.id from private.helpeat_outing_national_version v where p_zone<>'' and v.regions @> array[p_zone]
  ), geographic as materialized (
    select v.*, (e.active is distinct from true or e.organization_id is distinct from v.organization
      or e.place_id is distinct from v.place_id or gone.venue is not null) unavailable
    from spatial s join private.helpeat_outing_national_version v on v.id=s.id
    join private.helpeat_outing_national_member m on m.version=s.id and m.first_generation<=r.generation
      and (m.last_generation is null or m.last_generation>r.generation)
    left join public.establishments e on e.id=v.venue
    left join private.helpeat_outing_national_withdrawn gone on gone.venue=v.venue
  ), invalid as materialized (
    select v.id,v.labels->a.dish_id::text labels
    from geographic v join private.restaurant_dishes a on a.scope=v.scope and a.dish_id=any(v.dishes)
    where a.origin='manual' and not a.enabled
  ), masked as (
    select i.id,jsonb_agg(distinct l.value order by l.value) labels
    from invalid i cross join lateral jsonb_array_elements_text(i.labels) l(value) group by i.id
  ), regional as materialized (
    select v.venue,
      case when mask.labels is null then b.body else
        jsonb_set(b.body,'{venue}',(b.body->'venue')||menus.body) end as body,
      jsonb_build_object('denied',false,'masked',coalesce(mask.labels,'[]'::jsonb)) guard
    from geographic v
    left join masked mask on mask.id=v.id
    join private.helpeat_outing_national_blob b on b.key=coalesce(
      case when p_discovery and mask.labels is null then v.parts->>(case when p_language='fr' then 'discoveryFr' else 'discoveryVi' end) end,
      v.parts->>(case when p_language='fr' then 'indexFr' else 'indexVi' end))
    left join private.helpeat_outing_national_blob menus on mask.labels is not null and menus.key=v.parts->>'menu'
    where not v.unavailable and not exists(select from invalid i where i.id=v.id and labels is null)
  ), lexical_hits as materialized (
    select t.* from private.helpeat_outing_national_term t
    where (t.first_word=any(p_words) or (t.kind=4 and t.alternate_word=any(p_words)))
      and t.language in ('*',p_language)
      and exists(select from unnest(p_texts) txt where
        (t.plain<>'' and strpos(' '||txt||' ',' '||t.plain||' ')>0)
        or (t.kind=4 and t.alternate<>'' and strpos(' '||txt||' ',' '||t.alternate||' ')>0))
  ), owners as materialized (
    select x.lexicon,coalesce(owner.venue::text,'') first_venue
    from (select distinct lexicon from lexical_hits) x
    left join lateral (
      select v.venue from private.helpeat_outing_national_version v
      join private.helpeat_outing_national_member m on m.version=v.id and m.first_generation<=r.generation
        and (m.last_generation is null or m.last_generation>r.generation)
      join public.establishments e on e.id=v.venue and e.active and e.organization_id=v.organization
        and e.place_id is not distinct from v.place_id
      where v.lexicon=x.lexicon and x.lexicon<>r.dictionary
        and not exists(select from private.helpeat_outing_national_withdrawn w where w.venue=v.venue)
        and (private.helpeat_outing_national_guard(v.id)->>'denied')::boolean=false
      order by v.venue limit 1
    ) owner on true
    where x.lexicon=r.dictionary or owner.venue is not null
  ), live_hits as (
    select t.*,o.first_venue from lexical_hits t join owners o using(lexicon)
  ), terms as (
    select distinct on (kind,key,label) kind,key,label,len,first_venue,ordinal from live_hits
    order by kind,key,label,first_venue,ordinal
  )
  select jsonb_build_object('publication',r.id,'revision',r.generation,'compatibility',r.compatibility,
    'items',coalesce((select jsonb_agg(jsonb_build_object('venue',venue,'body',body,'guard',guard) order by venue) from regional
      where (guard->>'denied')::boolean=false),'[]'::jsonb),
    'lexicon',jsonb_build_object(
      'terms',coalesce((select jsonb_agg(jsonb_build_object('key',key,'label',label)
        order by len desc,kind,first_venue,ordinal) from terms where kind in (0,1,2)),'[]'::jsonb),
      'dishTerms',coalesce((select jsonb_agg(jsonb_build_object('key',key,'label',label)
        order by len desc,kind,first_venue,ordinal) from terms where kind in (0,1,3)),'[]'::jsonb),
      'categoryLabels',coalesce((select jsonb_agg(label order by first_venue,ordinal) from terms where kind=4),'[]'::jsonb),
      'zones',r.zones,
      'seenPlaceIds',coalesce((select jsonb_agg(v.place_id) from private.helpeat_outing_national_member m
        join private.helpeat_outing_national_version v on v.id=m.version
        where m.venue=any(p_seen) and m.first_generation<=r.generation and (m.last_generation is null or m.last_generation>r.generation)
          and v.place_id is not null),'[]'::jsonb)))
  into response;
  return response||jsonb_build_object('sql_ms',extract(epoch from clock_timestamp()-started)*1000);
end;
$$;

create function public.helpeat_outing_national_details(p_language text,p_pin uuid,p_ids uuid[],p_guards jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r private.helpeat_outing_national_release:=private.helpeat_outing_national_generation(p_pin,null);
declare started timestamptz:=clock_timestamp();
declare items jsonb;
begin
  if r.id is null or p_pin is null or p_language not in ('fr','vi') or cardinality(p_ids)>20 then return null; end if;
  with candidates as materialized (
    select v.id,v.venue,v.parts,ids.ord,private.helpeat_outing_national_guard(v.id) guard
    from unnest(p_ids) with ordinality ids(id,ord)
    join private.helpeat_outing_national_member m on m.venue=ids.id and m.first_generation<=r.generation
      and (m.last_generation is null or m.last_generation>r.generation)
    join private.helpeat_outing_national_version v on v.id=m.version
  )
  select coalesce(jsonb_agg(c.body||menus.body||i.body||scores.body||reports.body order by s.ord),'[]'::jsonb)
  into items from candidates s
  join private.helpeat_outing_national_blob c on c.key=s.parts->>'core'
  join private.helpeat_outing_national_blob menus on menus.key=s.parts->>'menu'
  join private.helpeat_outing_national_blob i on i.key=s.parts->>'images'
  join private.helpeat_outing_national_blob scores on scores.key=s.parts->>'rating'
  join private.helpeat_outing_national_blob reports on reports.key=s.parts->>(case when p_language='fr' then 'reportsFr' else 'reportsVi' end)
  where s.guard is not distinct from p_guards->s.venue::text and not (s.guard->>'denied')::boolean;
  if jsonb_array_length(items)<>cardinality(p_ids) then return null; end if;
  return jsonb_build_object('items',items,'sql_ms',extract(epoch from clock_timestamp()-started)*1000);
end;
$$;

create function public.helpeat_outing_national_check(p_pin uuid,p_ids uuid[],p_guards jsonb)
returns boolean language sql stable security definer set search_path='' as $$
  with context as (select (private.helpeat_outing_national_generation(p_pin,null)).generation gen)
  select p_pin is not null and cardinality(p_ids)<=20 and gen is not null and (
    select count(*) from unnest(p_ids) i(venue)
    join private.helpeat_outing_national_member m on m.venue=i.venue and m.first_generation<=gen
      and (m.last_generation is null or m.last_generation>gen)
    where private.helpeat_outing_national_guard(m.version) is not distinct from p_guards->i.venue::text
      and not (p_guards->i.venue::text->>'denied')::boolean
  )=cardinality(p_ids) from context
$$;

create function public.helpeat_outing_national_zones()
returns text[] language sql stable security definer set search_path='' as $$
  select (private.helpeat_outing_national_generation(null,null)).zones
$$;

-- Keep active, predecessor and every unexpired pin. Each call limits the
-- number of intervals/blobs it retires.
create function private.helpeat_outing_national_prune(p_limit int default 250)
returns void language plpgsql set search_path='' as $$
declare minimum bigint;
declare unused_lexicon text;
begin
  if not pg_try_advisory_xact_lock(39724702) then return; end if;
  select min(generation) into minimum from private.helpeat_outing_national_release
  where published_at is not null and (superseded_at is null or superseded_at>statement_timestamp()-interval '24 hours'
    or id=(select id from private.helpeat_outing_national_release where superseded_at is not null order by published_at desc limit 1));
  delete from private.helpeat_outing_national_member m where (m.venue,m.first_generation) in (
    select venue,first_generation from private.helpeat_outing_national_member
    where last_generation<=minimum limit greatest(1,least(p_limit,500)));
  delete from private.helpeat_outing_national_work w where (w.release,w.venue) in (
    select w.release,w.venue from private.helpeat_outing_national_work w
    join private.helpeat_outing_national_release r on r.id=w.release
    where (r.preview or r.failure is not null or r.published_at is not null) and r.cutoff<statement_timestamp()-interval '2 days'
    limit greatest(1,least(p_limit,500)));
  delete from private.helpeat_outing_national_version v where v.id in (
    select v.id from private.helpeat_outing_national_version v
    where not exists(select from private.helpeat_outing_national_member m where m.version=v.id)
      and not exists(select from private.helpeat_outing_national_work w where w.version=v.id)
    limit greatest(1,least(p_limit,500)));
  delete from private.helpeat_outing_national_proof p where p.key in (
    select p.key from private.helpeat_outing_national_proof p
    where not exists(select from private.helpeat_outing_national_blob_ref b where b.blob=p.blob)
    limit greatest(1,least(p_limit,500)));
  delete from private.helpeat_outing_national_blob b where b.key in (
    select b.key from private.helpeat_outing_national_blob b
    where not exists(select from private.helpeat_outing_national_blob_ref r where r.blob=b.key)
      and not exists(select from private.helpeat_outing_national_proof p where p.blob=b.key)
    limit greatest(1,least(p_limit,500)));
  delete from private.helpeat_outing_national_release r where r.id in (
    select r.id from private.helpeat_outing_national_release r
    where (r.generation<minimum or (r.failure is not null or r.preview) and r.published_at is null)
      and r.cutoff<statement_timestamp()-interval '2 days'
      and not exists(select from private.helpeat_outing_national_work w where w.release=r.id)
    limit 1);
  -- Even a large national dictionary is retired in bounded chunks.
  select l.key into unused_lexicon from private.helpeat_outing_national_lexicon l
    where not exists(select from private.helpeat_outing_national_version v where v.lexicon=l.key)
      and not exists(select from private.helpeat_outing_national_release r where r.dictionary=l.key)
    order by l.retiring desc,l.key limit 1 for update skip locked;
  if unused_lexicon is not null then
    update private.helpeat_outing_national_lexicon set retiring=true where key=unused_lexicon and not retiring;
    delete from private.helpeat_outing_national_term t where (t.lexicon,t.language,t.kind,t.ordinal) in (
      select t.lexicon,t.language,t.kind,t.ordinal from private.helpeat_outing_national_term t
      where t.lexicon=unused_lexicon limit greatest(1,least(p_limit,500)));
    delete from private.helpeat_outing_national_lexicon l where l.key=unused_lexicon
      and not exists(select from private.helpeat_outing_national_term t where t.lexicon=l.key);
  end if;
  delete from private.helpeat_outing_national_event where service_day in (
    select service_day from private.helpeat_outing_national_event
    where service_day<(statement_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date-60 limit 10);
end;
$$;

do $$
declare f record;
begin
  for f in select n.nspname as schema,p.oid::regprocedure signature
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('public','private') and p.proname like 'helpeat_outing_national_%'
  loop
    execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
    if f.schema='public' then execute format('grant execute on function %s to service_role',f.signature); end if;
  end loop;
end;
$$;
notify pgrst,'reload schema';
commit;
