-- Run only in the isolated clone containing the archived V14 source fixtures.
begin;
set local statement_timeout='30s';
set local plpgsql.check_asserts=on;

do $$
declare at timestamptz:='2026-12-26 00:10:00+07';
declare venue_id uuid;
declare venue_place text;
declare dish_id uuid:=gen_random_uuid();
declare previous text;
declare current text;
declare initial_stamp uuid;
declare proof_data jsonb;
declare checks int:=0;
begin
  update helpeat_nightly.settings set enabled=true,source_ready=true,dictionary=(
    select n.dictionary from private.helpeat_outing_national_active a
    join private.helpeat_outing_national_release n on n.id=a.release
  ),dictionary_stamp=null,global_source_stamp=null;
  select e.id,e.place_id into strict venue_id,venue_place from public.establishments e where e.active order by e.id limit 1;
  insert into private.helpeat_common_catalog(establishment_id,place_id,outing_core,rating,reports_vi)
  values(venue_id,venue_place,jsonb_build_object('id',venue_id,'name','Restaurant de recette nocturne','menu',
    jsonb_build_array(jsonb_build_object('name','Phở bò')))::text,'{"homeScore":4.9}','[]');
  insert into private.dish_names(id,name) values(dish_id,'Phở bò');
  insert into private.restaurant_dish_profiles(scope,revision,specialty_id) values(private.dish_scope(venue_id),1,dish_id);
  insert into private.restaurant_dishes(scope,dish_id,origin,enabled) values(private.dish_scope(venue_id),dish_id,'manual',true);
  perform helpeat_nightly.mark(venue_id,15);
  assert helpeat_nightly.collect_source(8,'2026-12-26 06:00:00+07')=0,'source capture ran in daytime';
  checks:=checks+1;
  assert helpeat_nightly.collect_source(8,at)=1,'baseline V14 capture';
  select material into strict previous from helpeat_nightly.pending where venue=venue_id;
  select proof_input into strict proof_data from helpeat_nightly.bindings where venue=venue_id;
  assert not exists(select from helpeat_nightly.dirty where venue=venue_id),'baseline journal not acknowledged';
  checks:=checks+1;

  update private.helpeat_common_catalog c set outing_core=(c.outing_core::jsonb||'{"updated_at":"ignored fixture timestamp"}')::text
    where c.establishment_id=venue_id;
  assert not exists(select from helpeat_nightly.dirty where venue=venue_id),'timestamp-only projection was journaled';
  checks:=checks+1;
  update private.helpeat_common_catalog c set rating=c.rating||'{"homeScore":4.9123}' where c.establishment_id=venue_id;
  update private.helpeat_common_catalog c set reports_vi='[]',reports_fr=null where c.establishment_id=venue_id;
  select stamp into strict initial_stamp from helpeat_nightly.dirty where venue=venue_id;
  assert (select count(*) from helpeat_nightly.dirty where venue=venue_id)=1,'projection events not coalesced in same transaction';
  assert (select mask&2=2 from helpeat_nightly.dirty where venue=venue_id),'rating bit missing';
  assert helpeat_nightly.collect_source(8,at)=1,'rating capture';
  select material into strict current from helpeat_nightly.pending where venue=venue_id;
  assert previous<>current,'material rating was ignored';
  assert (select proof_input from helpeat_nightly.bindings where venue=venue_id)=proof_data,'proof input changed with rating';
  checks:=checks+2;

  update private.restaurant_dishes d set enabled=false
  where d.scope=private.dish_scope(venue_id) and d.enabled;
  assert exists(select from helpeat_nightly.dirty where venue=venue_id and mask&8=8),'V14 edit missing from journal';
  assert not helpeat_nightly.record_source(venue_id,array[initial_stamp],null),'older collection removed a newer event';
  assert helpeat_nightly.collect_source(8,at)>0,'V14 change not collected';
  assert (select proof_input->'dishes' from helpeat_nightly.bindings where venue=venue_id)='[]'::jsonb,'disabled dish still in captured proof input';
  checks:=checks+2;

  insert into cron.job_run_details values(1,53,at,'running');
  assert helpeat_nightly.tick(at)='deferred_load','running maintenance did not defer the coordination';
  assert not exists(select from net.night_requests),'Edge was dispatched with maintenance in progress';
  delete from cron.job_run_details where runid=1;
  checks:=checks+1;

  assert not has_function_privilege('anon','public.helpeat_night_authorize(text,uuid)','execute');
  assert not has_function_privilege('authenticated','public.helpeat_night_finish(uuid,uuid,jsonb)','execute');
  checks:=checks+1;
  raise notice 'Nightly source archive: % checks passed',checks;
end;
$$;
rollback;
