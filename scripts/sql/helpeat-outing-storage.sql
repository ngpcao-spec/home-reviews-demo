-- Manifest only. Catalogue payloads are private immutable Storage objects.
create schema if not exists helpeat_regional_storage;
revoke all on schema helpeat_regional_storage from public,anon,authenticated;

create table if not exists helpeat_regional_storage.assets (
  sha text primary key check(sha ~ '^[0-9a-f]{64}$'),
  json_bytes integer not null check(json_bytes between 1 and 6291456),
  gzip_bytes integer not null check(gzip_bytes between 1 and 2097152)
);

create table if not exists helpeat_regional_storage.releases (
  publication uuid primary key,
  compatibility text not null,
  bucket text not null check(bucket ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  ready_at timestamptz,
  ready boolean generated always as (ready_at is not null) stored
);

create table if not exists helpeat_regional_storage.entries (
  publication uuid references helpeat_regional_storage.releases not null,
  language text not null check(language in ('fr','vi')),
  venue uuid not null,
  index_sha text references helpeat_regional_storage.assets not null,
  discovery_sha text references helpeat_regional_storage.assets not null,
  detail_sha text references helpeat_regional_storage.assets not null,
  primary key(publication,language,venue)
);

create table if not exists helpeat_regional_storage.chunks (
  publication uuid references helpeat_regional_storage.releases not null,
  witness text not null check(witness ~ '^[0-9a-f]{64}$'),
  metadata jsonb not null,
  primary key(publication,witness)
);

create or replace function helpeat_regional_storage.objects_present(p_publication uuid)
returns boolean language sql stable security definer set search_path='' as $$
  with release as (
    select bucket from helpeat_regional_storage.releases where publication=p_publication
  ), needed as (
    select index_sha sha from helpeat_regional_storage.entries where publication=p_publication
    union select discovery_sha from helpeat_regional_storage.entries where publication=p_publication
    union select detail_sha from helpeat_regional_storage.entries where publication=p_publication
  )
  select exists(select from release r join storage.buckets b on b.id=r.bucket where not b.public)
    and not exists (
      select from needed n join helpeat_regional_storage.assets a using(sha) cross join release r
      left join storage.objects o on o.bucket_id=r.bucket and o.name='v2/'||n.sha||'.gz'
      where o.id is null or o.metadata->>'size' is distinct from a.gzip_bytes::text
    );
$$;
revoke all on function helpeat_regional_storage.objects_present(uuid) from public,anon,authenticated;
