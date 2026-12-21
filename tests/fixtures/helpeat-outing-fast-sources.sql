-- Source shapes used by the isolated publication tests and native benchmark.
create role anon; create role authenticated; create role service_role;
create schema private;
create table public.establishments(id uuid primary key, organization_id uuid not null, place_id text, active boolean);
create table private.helpeat_common_rollout(outing_active boolean);
create table private.helpeat_common_publication(enabled boolean,outing_revision bigint,terms text,
  reconciled_at timestamptz,reports_reconciled_at timestamptz);
create table private.helpeat_common_changes(establishment_id uuid primary key,change_id bigint,mask int,report_error text);
create table private.helpeat_common_catalog(establishment_id uuid primary key,place_id text,outing_core text,rating jsonb,
  reports_vi text,reports_fr text);
create table private.menu_dish_ai_targets(establishment_id uuid,scope text,published_id uuid,published_source_run text,
  run_id uuid,source_run text,source_raw jsonb,primary key(scope,establishment_id));
create table private.menu_dish_ai_runs(id uuid primary key,place_id text,status text,contract text);
create table private.restaurant_dishes(scope text,dish_id bigint,origin text,primary key(scope,dish_id));
create table private.restaurant_dish_profiles(scope text primary key,revision bigint);
create table private.menu_v14_variant_reviews(scope text, source_run text, source_row int, classification_id uuid, dish_id bigint,
  primary key(scope,source_run,source_row,classification_id,dish_id));
create table private.dish_menu_evidence(scope text,run_id text,source_row int,dish_id bigint,decision text,original jsonb,
  primary key(scope,run_id,source_row));
create table private.dish_names(id bigint primary key,name text);
create table private.menu_dish_ai_settings(singleton boolean,enabled boolean,admission_contract text);
create table private.helpeat_menu_cleanup_batches(id uuid primary key,active boolean);
create table private.helpeat_menu_cleanup_lots(batch_id uuid,establishment_id uuid,place_id text,scope text,
  source_run text,menu_sha256 text,published_id uuid,profile_revision bigint,manual_sha256 text,daily_extra jsonb,outing_menu jsonb,
  primary key(batch_id,establishment_id));
create table private.shared_restaurant_runtime(singleton boolean,enabled boolean);
create table private.shared_restaurant_establishments(establishment_id uuid,restaurant_id uuid,organization_id uuid);
create table private.shared_restaurant_subscriptions(restaurant_id uuid,organization_id uuid);
create table private.shared_restaurant_pilot_places(place_id text primary key);
insert into private.helpeat_common_rollout values (true);
insert into private.helpeat_common_publication values (true,627,'[]',now(),now());
insert into private.menu_dish_ai_settings values(true,true,'menu-dish-ai-v14');
insert into private.shared_restaurant_runtime values(true,true);

-- The actual public functions are installed by the native benchmark. These
-- adapters keep the local domains strictly within the frozen inputs.
create function private.dish_scope(uuid) returns text language sql stable as $$ select 'establishment:'||$1::text $$;
create function private.menu_v14_published_offers(text) returns table(dish_id bigint,offer jsonb)
language sql stable as $$ select null::bigint,null::jsonb where false $$;
create function private.helpeat_common_pending_outing(text,text) returns json language plpgsql stable as $$
begin raise exception 'Fixture data must be reconciled before measuring legacy catalogue latency'; end $$;
create function public.restaurant_light_v12_helpeat_source(text) returns jsonb language plpgsql stable as $$
begin raise exception 'Fixture data must be reconciled before measuring the direct path'; end $$;
create function public.helpeat_outing_d_catalog(p_language text,p_algorithm text)
returns table(catalogue json,revision bigint,source text,sql_ms double precision,basis text,
  observed_at timestamptz,culinary jsonb,evidence jsonb) language sql stable as $$
  select '{}'::json,627::bigint,'projected'::text,1::double precision,'fixture'::text,now(),'{}'::jsonb,null::jsonb
$$;
