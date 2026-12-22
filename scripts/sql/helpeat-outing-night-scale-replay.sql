-- Run only in the local clone after the 5,000-venue qualification.
-- Precompiled synthetic versions exercise routing and manifest planning,
-- with no prediction about Edge compilation time or hosted performance.
begin;
set local statement_timeout='90s';
do $$
declare base private.helpeat_outing_national_release;
declare sample private.helpeat_outing_national_version;
declare receipt uuid;
declare at timestamptz:='2027-01-02T01:00:00+07';
declare started timestamptz;
declare planning_ms numeric;
declare task_count integer;
declare routes integer;
declare witness_before pg_lsn;
begin
  select r.* into strict base from private.helpeat_outing_national_active a
  join private.helpeat_outing_national_release r on r.id=a.release;
  if base.expected<>5000 then raise exception 'Expected the 5,000-row local baseline'; end if;
  select v.* into strict sample from private.helpeat_outing_national_member m
  join private.helpeat_outing_national_version v on v.id=m.version
  where m.last_generation is null and v.location is not null order by m.venue limit 1;

  insert into private.helpeat_outing_national_release
    (service_day,base,source_snapshot,cutoff,expected,preview,dictionary,compatibility,captured,sealed_at,ready_at)
  values(helpeat_nightly.night(at),base.id,'local-scale-20000',at,20000,true,base.dictionary,base.compatibility,20000,at,at)
    returning id into receipt;

  with added as (
    insert into private.helpeat_outing_national_version(venue,material,organization,place_id,scope,dishes,labels,location,regions,zones,parts,lexicon)
    select md5('night-scale-20000:'||n)::uuid,encode(sha256(convert_to('night-scale-20000:'||n,'UTF8')),'hex'),
      sample.organization,'night-scale-20000:'||n,'night-scale-20000:'||n,sample.dishes,sample.labels,
      point(case n%4 when 0 then 109.19 when 1 then 105.84 when 2 then 106.69 else 108.22 end+(n%61)/1200.0,
        case n%4 when 0 then 12.24 when 1 then 21.03 when 2 then 10.77 else 16.06 end+(n%43)/1200.0),
      sample.regions,sample.zones,sample.parts,sample.lexicon
    from generate_series(1,15000) n returning id,venue,material
  )
  insert into private.helpeat_outing_national_work(release,venue,material,version)
    select receipt,venue,material,id from added;

  started:=clock_timestamp();
  witness_before:=pg_current_wal_insert_lsn();
  task_count:=helpeat_nightly.plan_fragments(receipt,at);
  planning_ms:=extract(epoch from clock_timestamp()-started)*1000;
  select count(*) into routes from helpeat_nightly.routes where release=receipt;
  assert routes=40000 and task_count>0;
  raise notice 'Nightly scale: %',jsonb_build_object('venues',20000,'initial_baseline',base.expected,
    'precompiled_added',15000,'bilingual_routes',routes,'fragment_tasks_before_size_checks',task_count,
    'planning_ms_sql_local',planning_ms,'wal_bytes_during_planning',pg_wal_lsn_diff(pg_current_wal_insert_lsn(),witness_before),
    'commit',false);
end;
$$;
rollback;
