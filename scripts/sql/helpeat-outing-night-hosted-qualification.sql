-- Apply only after installing the independent Helpeat-Test schema and Edge function.
-- The two prior midnight test lanes, publications and jobs are read-only here.
do $$
declare token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
  if not exists(select from storage.buckets where id='helpeat-test-regional-v2' and not public) then
    raise exception 'Helpeat-Test private bucket missing';
  end if;
  perform vault.create_secret(token,'helpeat-night-qual-20261222','Short-lived Helpeat-Test nightly qualification token');
  insert into helpeat_nightly.settings(bucket,endpoint,secret_name,fingerprint,dictionary,bootstrap_expected,source_ready)
  values('helpeat-test-regional-v2','https://jyymmmbzfdxyhocucarv.supabase.co/functions/v1/helpeat-outing-night-worker',
    'helpeat-night-qual-20261222',encode(sha256(convert_to(token,'UTF8')),'hex'),
    helpeat_night_qual_base.helpeat_outing_national_put_lex('[]'),2,true);
end;
$$;

create table helpeat_nightly.qualification (
  service_day date primary key,
  staged_at timestamptz not null,
  phase text,
  ticks integer not null default 0,
  sql_ms numeric not null default 0,
  max_sql_ms numeric not null default 0,
  last_error text,
  published uuid,
  fr integer,
  vi integer,
  previous_pin_ok boolean,
  shared_objects integer
);

create function helpeat_nightly.qualification_tick()
returns void language plpgsql set search_path='' as $$
declare started timestamptz:=clock_timestamp();
declare at timestamptz:=statement_timestamp();
declare day date:=helpeat_nightly.night(at);
declare base uuid;
declare phase_name text;
declare published_id uuid;
declare elapsed numeric;
declare source record;
begin
  -- Run well after both protected midnight windows and stop after two slots.
  if day not in (date '2026-12-23',date '2026-12-24') or day is null then return; end if;
  if (at at time zone 'Asia/Ho_Chi_Minh')::time>=time '02:55' then
    update helpeat_nightly.settings set enabled=false where enabled;
    if day=date '2026-12-24' then
      perform cron.unschedule('helpeat-night-qual-20261222');
      delete from vault.secrets where name='helpeat-night-qual-20261222';
    end if;
    return;
  end if;
  if (at at time zone 'Asia/Ho_Chi_Minh')::time<time '01:00' then return; end if;

  if not exists(select from helpeat_nightly.qualification q where q.service_day=day) then
    insert into helpeat_nightly.qualification(service_day,staged_at) values(day,at);
    update helpeat_nightly.settings set enabled=true;
    if day=date '2026-12-23' or exists(select from helpeat_nightly.qualification where service_day=date '2026-12-23' and published is not null) then
      for source in select e.id,e.place_id,e.organization_id,number from (
        select e.*,row_number() over(order by e.id) number from helpeat_qualification_abcd.establishments e where e.active
        order by e.id limit 2
      ) e where day=date '2026-12-23' or number=1
      loop
        perform helpeat_nightly.mark(source.id,15);
        perform helpeat_nightly.record_source(source.id,array(select stamp from helpeat_nightly.dirty where venue=source.id),
          jsonb_build_object('organization',source.organization_id,'scope','establishment:'||source.id,'dishes','[]'::jsonb,
            'reportsFr','[]'::jsonb,'evidence','[]'::jsonb,'venue',jsonb_build_object('id',source.id,'placeId',source.place_id,
              'name','Restaurant de qualification Supabase '||source.number,'type','restaurant','cuisines',jsonb_build_array('Vietnamienne'),
              'point',jsonb_build_object('latitude',12.239+source.number*0.001,'longitude',109.196),
              'zones',jsonb_build_array('Nha Trang'),'menu',
                jsonb_build_array(jsonb_build_object('name','Phở bò'),jsonb_build_object('name','Tôm sú nướng')),
              'reportSheets','[]'::jsonb,'homeReviewCount',10,'homeScore',
                case when day=date '2026-12-24' then 4.75 else 4.5 end)));
      end loop;
    end if;
  end if;

  if exists(select from helpeat_nightly.qualification q where q.service_day=day and q.published is not null) then return; end if;
  begin
    phase_name:=helpeat_nightly.tick(at);
  exception when others then
    update helpeat_nightly.qualification set phase='error',last_error=sqlstate||':'||left(sqlerrm,160)
      where service_day=day;
    return;
  end;
  elapsed:=extract(epoch from clock_timestamp()-started)*1000;
  update helpeat_nightly.qualification q set phase=phase_name,ticks=ticks+1,sql_ms=sql_ms+elapsed,max_sql_ms=greatest(max_sql_ms,elapsed)
    where q.service_day=day;
  -- A worker nudge may have published between two scheduled ticks.
  select e.active into published_id from helpeat_night_qual_base.helpeat_outing_national_event e
    where e.service_day=day and e.status='published';
  if published_id is null then return; end if;
  select r.base into base from helpeat_night_qual_base.helpeat_outing_national_release r where r.id=published_id;
  update helpeat_nightly.qualification q set published=published_id,phase='published',
    fr=(select count(*) from helpeat_night_test_store.entries where publication=published_id and language='fr'),
    vi=(select count(*) from helpeat_night_test_store.entries where publication=published_id and language='vi'),
    previous_pin_ok=(base is null or (helpeat_night_qual_base.helpeat_outing_national_generation(base,at)).id=base),
    shared_objects=(select count(*) from (
      select unnest(array[index_sha,discovery_sha,detail_sha]) from helpeat_night_test_store.entries where publication=published_id
      intersect
      select unnest(array[index_sha,discovery_sha,detail_sha]) from helpeat_night_test_store.entries where publication=base
    ) reusable)
    where q.service_day=day;
end;
$$;

revoke all on all functions in schema helpeat_nightly from public,anon,authenticated,service_role;

-- 01:00 to 02:55 Asia/Ho_Chi_Minh. The second slot revokes only its own token.
select cron.schedule('helpeat-night-qual-20261222','* 18-19 22,23 12 *',
  $job$select helpeat_nightly.qualification_tick();$job$);
