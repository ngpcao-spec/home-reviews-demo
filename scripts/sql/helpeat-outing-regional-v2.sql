-- Isolated qualification schema. This file neither schedules jobs nor changes
-- the national publication, and the reader keeps the existing pin and guards.
create schema if not exists helpeat_regional_v2;
revoke all on schema helpeat_regional_v2 from public, anon, authenticated;

create table if not exists helpeat_regional_v2.assets (
  sha text primary key check (sha ~ '^[0-9a-f]{64}$'),
  json_bytes integer not null check (json_bytes between 1 and 6291456),
  gzip_bytes integer not null check (gzip_bytes between 1 and 2097152),
  pg_body text check (pg_body is null or length(pg_body)=4*((gzip_bytes+2)/3))
);

create table if not exists helpeat_regional_v2.releases (
  publication uuid primary key,
  compatibility text not null,
  ready boolean not null default false
);

create table if not exists helpeat_regional_v2.entries (
  publication uuid references helpeat_regional_v2.releases not null,
  language text not null check (language in ('fr','vi')),
  venue uuid not null,
  index_sha text references helpeat_regional_v2.assets not null,
  discovery_sha text references helpeat_regional_v2.assets not null,
  detail_sha text references helpeat_regional_v2.assets not null,
  primary key(publication,language,venue)
);

create or replace function public.helpeat_regional_v2_assets(p_keys text[])
returns json language plpgsql stable security definer set search_path='' as $$
declare started timestamptz:=clock_timestamp();
declare payload json;
begin
  select coalesce(json_object_agg(sha,pg_body),'{}'::json) into payload
  from helpeat_regional_v2.assets
  where cardinality(p_keys) <= 16 and sha=any(p_keys) and pg_body is not null;
  return json_build_object('assets',payload,'sql_ms',extract(epoch from clock_timestamp()-started)*1000);
end;
$$;
revoke all on function public.helpeat_regional_v2_assets(text[]) from public,anon,authenticated;
grant execute on function public.helpeat_regional_v2_assets(text[]) to service_role;
