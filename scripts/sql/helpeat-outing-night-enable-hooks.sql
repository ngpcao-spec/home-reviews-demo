-- Opt-in candidate. Install only after checking the actual source contract.
-- Bootstrap starts after all hooks are attached, including the dictionary.
begin;
set local lock_timeout='500ms';

create trigger helpeat_nightly_catalogue after insert or update or delete on private.helpeat_common_catalog
for each row execute function helpeat_nightly.catalogue_event();
create trigger helpeat_nightly_terms after update of terms on private.helpeat_common_publication
for each row when(old.terms is distinct from new.terms) execute function helpeat_nightly.dictionary_event();
create trigger helpeat_nightly_identity after insert or update of active,place_id,organization_id or delete on public.establishments
for each row execute function helpeat_nightly.identity_event();

do $$
declare relation text;
begin
  foreach relation in array array[
    'menu_dish_ai_targets','menu_dish_ai_runs','menu_dish_ai_settings','restaurant_dishes','restaurant_dish_profiles',
    'dish_names','dish_menu_evidence','menu_v14_variant_reviews','helpeat_menu_cleanup_batches','helpeat_menu_cleanup_lots',
    'shared_restaurant_establishments','shared_restaurant_subscriptions','shared_restaurant_runtime'
  ] loop
    execute format('create trigger helpeat_nightly_proof after insert or update or delete on private.%I for each row execute function helpeat_nightly.proof_event()',relation);
  end loop;
end;
$$;

update helpeat_nightly.settings set global_source_stamp=gen_random_uuid(),global_cursor=null,dictionary_stamp=gen_random_uuid();
commit;
