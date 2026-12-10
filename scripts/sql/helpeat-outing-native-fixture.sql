-- Complements the frozen V14 fixture for a dual-catalogue, native PostgreSQL replay.
-- The original daily projection migration is loaded from the Helpeat repository.
create role authenticator noinherit login;
grant anon, authenticated, service_role to authenticator;
grant usage on schema private to authenticated;

create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
$$;
create function public.helpeat_google_user() returns uuid language sql stable security definer set search_path='' as $$
  select case when current_setting('request.jwt.claims',true)::jsonb#>>'{app_metadata,provider}'='google'
    then auth.uid() end;
$$;
revoke all on function public.helpeat_google_user() from public,anon;
grant execute on function public.helpeat_google_user() to authenticated,service_role;

alter table public.establishments add column google_maps_url text;
alter table public.reviews add column external_review_id text;
create unique index on public.reviews(establishment_id,external_review_id);
alter table private.menu_dish_ai_targets add column run_id uuid, add column source_run text;
update private.menu_dish_ai_targets set run_id=published_id,source_run=published_source_run;
alter table private.restaurant_dish_profiles add column specialty_origin text, add column specialty_evidence jsonb;
update private.restaurant_dish_profiles set specialty_origin='automatic';
alter table private.dish_menu_evidence add column run_id text, add column dish_id bigint,
  add column decision text, add column original jsonb;

create table private.dish_images(dish_id bigint primary key,image_url text,image_source text);
create view private.current_named_restaurant_specialties as
  select scope,specialty_id as dish_id from private.restaurant_dish_profiles where false;
create view private.published_menu_restaurant_specialties as
  select scope,specialty_id as dish_id from private.restaurant_dish_profiles;
create function private.dish_phrase(text,text) returns boolean language sql immutable strict as $$
  select strpos(' '||private.dish_key($1)||' ',' '||private.dish_key($2)||' ')>0
$$;
create function private.menu_v14_has_published_base(text,bigint) returns boolean language sql stable as $$
  select exists(select from private.restaurant_dishes d where d.scope=$1 and d.dish_id=$2 and d.enabled)
$$;
drop function private.menu_v14_published_offers(text);
create function private.menu_v14_published_offers(text) returns table(dish_id bigint,offer jsonb) language sql stable as $$
  select d.dish_id,jsonb_build_object('name',n.name,'context','general','display',jsonb_build_object('vi',n.name,'fr',n.name))
  from private.restaurant_dishes d join private.dish_names n on n.id=d.dish_id where d.scope=$1 and d.enabled
  union all
  select p.specialty_id,jsonb_build_object('variantOf',jsonb_build_object('name',r.result->'variantBase'))
  from private.menu_dish_ai_targets t join private.menu_dish_ai_runs r on r.id=t.published_id
  join private.restaurant_dish_profiles p on p.scope=t.scope where t.scope=$1
$$;

create function private.helpeat_read_catalog() returns jsonb language plpgsql stable as $$
begin return private.helpeat_build_catalog_projection(null); end;
$$;
create function private.helpeat_read_rated_catalog() returns jsonb language sql stable as $$
  select '{}'::jsonb
$$;
grant execute on function private.helpeat_read_rated_catalog() to authenticated;
create function public.helpeat_catalog() returns jsonb language sql stable set search_path='' as $$
  select private.helpeat_read_rated_catalog()
$$;
revoke all on function public.helpeat_catalog() from public,anon;
grant execute on function public.helpeat_catalog() to authenticated;

-- The rest of the daily migration also defines precalculation RPCs. The
-- catalogue test does not read users' meals or execute those routines.
create table auth.identities(user_id uuid,provider text);
create table private.helpeat_daily_preparations(id uuid);
create table private.helpeat_erasure_guard(subject_hash text,until_at timestamptz);

-- Only the recommendation audit sinks are stubbed in the isolated Edge run.
create function public.restaurant_light_v12_log(p_user uuid,p_search jsonb) returns boolean
language sql as $$select true$$;
revoke all on function public.restaurant_light_v12_log(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.restaurant_light_v12_log(uuid,jsonb) to service_role;
revoke all on function public.restaurant_light_v12_helpeat_source(text) from public,anon,authenticated;
grant execute on function public.restaurant_light_v12_helpeat_source(text) to service_role;
analyze;
