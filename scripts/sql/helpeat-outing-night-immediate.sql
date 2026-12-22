-- Helpeat-Test only. This lane has its own namespace, bucket and one-shot Cron.
create table helpeat_night_now.fixture (
  venue uuid primary key, initial jsonb not null, amended jsonb not null, modified boolean not null
);
create table helpeat_night_now.results (
  step int primary key, started_at timestamptz not null, finished_at timestamptz,
  candidates int not null, publication uuid, predecessor uuid, fr int, vi int,
  objects int, reused_objects int, reused_venues int, resumed_venues int, all_objects_present boolean,
  checkpoint_before jsonb not null, checkpoint_after jsonb,
  guarded_missing_object boolean, guarded_missing_language boolean, pinned_previous boolean, empty_exit boolean
);
create table helpeat_night_now.ticks (
  at timestamptz not null, step int not null, phase text not null, wall_ms numeric not null,
  error text
);
create table helpeat_night_now.fault (
  step int primary key, injected_at timestamptz not null, ticket uuid not null
);

create function helpeat_night_now.collect_source(p_limit integer,p_at timestamptz)
returns integer language plpgsql set search_path='' as $$
declare selected record;
declare changed int:=0;
begin
  if helpeat_night_now.night(p_at) is null then return 0; end if;
  for selected in
    with batch as (
      select d.venue,array_agg(d.stamp) stamps from helpeat_night_now.dirty d group by d.venue
      order by d.venue limit greatest(1,least(p_limit,64))
    )
    select p.venue,p.stamps,case when c.step=1 then f.initial else f.amended end body
    from batch p join helpeat_night_now.fixture f using(venue) cross join helpeat_night_now.recipe c
  loop
    if helpeat_night_now.record_source(selected.venue,selected.stamps,selected.body) then changed:=changed+1; end if;
  end loop;
  return changed;
end;
$$;

create function public.helpeat_now_interrupt(p_ticket uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  insert into helpeat_night_now.fault(step,injected_at,ticket)
  select 2,clock_timestamp(),p_ticket from helpeat_night_now.recipe c cross join helpeat_night_now.settings s
  where c.step=2 and c.status='running' and s.ticket=p_ticket and s.ticket_kind='venues' and s.ticket_started
  on conflict(step) do nothing;
  return found;
end;
$$;
revoke all on function public.helpeat_now_interrupt(uuid) from public,anon,authenticated;
grant execute on function public.helpeat_now_interrupt(uuid) to service_role;

create function helpeat_night_now.checkpoint()
returns jsonb language sql volatile set search_path='' as $$
  select jsonb_build_object('at',clock_timestamp(),'lsn',pg_current_wal_insert_lsn(),
    'requests',(select requests from helpeat_night_now.settings),
    'db', (select jsonb_build_object('reads',blks_read,'hits',blks_hit,'temp_bytes',temp_bytes,'temp_files',temp_files,
      'read_ms',blk_read_time,'write_ms',blk_write_time,'deadlocks',deadlocks,'reset',stats_reset)
      from pg_stat_database where datname=current_database()),
    'wal_records',(select wal_records from pg_stat_wal),
    'stored', (select jsonb_build_object('objects',count(*),'bytes',coalesce(sum((metadata->>'size')::bigint),0))
      from storage.objects where bucket_id='helpeat-night-immediate-test'))
$$;

create function helpeat_night_now.collect_responses()
returns void language sql volatile set search_path='' as $$
  update helpeat_night_now.dispatch d set status=r.status_code,
    body=case when r.content_type like 'application/json%' and left(r.content,1)='{' then r.content::jsonb end,
    received_at=r.created,network_error=coalesce(r.error_msg,case when r.timed_out then 'timeout' end)
  from net._http_response r where d.received_at is null and d.request_id=r.id
$$;

create function helpeat_night_now.reject_partial(p_release uuid,p_previous uuid,p_at timestamptz)
returns void language plpgsql set search_path='' as $$
declare venue_id uuid;
declare missing_sha text:=encode(sha256(convert_to(gen_random_uuid()::text,'utf8')),'hex');
begin
  select venue into strict venue_id from helpeat_night_now_store.entries where publication=p_release and language='vi'
  order by venue limit 1;
  begin
    insert into helpeat_night_now_store.assets values(missing_sha,1,1);
    update helpeat_night_now_store.entries set detail_sha=missing_sha where publication=p_release and language='vi' and venue=venue_id;
    if helpeat_night_now.publish(p_release,p_at) is not null or
      (select release from helpeat_night_now_native.helpeat_outing_national_active) is distinct from p_previous then
      raise exception 'Missing Storage object altered the active catalogue';
    end if;
    raise sqlstate 'P9130';
  exception when sqlstate 'P9130' then null;
  end;
  begin
    delete from helpeat_night_now_store.entries where publication=p_release and language='vi' and venue=venue_id;
    if helpeat_night_now.publish(p_release,p_at) is not null or
      (select release from helpeat_night_now_native.helpeat_outing_national_active) is distinct from p_previous then
      raise exception 'Incomplete VI manifest altered the active catalogue';
    end if;
    raise sqlstate 'P9130';
  exception when sqlstate 'P9130' then null;
  end;
  update helpeat_night_now.results set guarded_missing_object=true,guarded_missing_language=true where step=2;
end;
$$;

-- The normal completion nudge still drives the actual coordinator. In the
-- interrupted recipe it leaves the sealed draft for the single validation probe.
create or replace function public.helpeat_now_nudge()
returns text language sql volatile security definer set search_path='' as $$
  select case when exists(select from helpeat_night_now.recipe c join helpeat_night_now.results r using(step)
    cross join helpeat_night_now.settings s join helpeat_night_now_store.releases m on m.publication=s.draft and m.ready
    where c.step=2 and r.guarded_missing_object is null)
  then 'awaiting_partial_publication_probe' else helpeat_night_now.tick(statement_timestamp()) end
$$;

create function helpeat_night_now.stop(p_status text,p_reason text)
returns void language plpgsql set search_path='' as $$
begin
  update helpeat_night_now.recipe set status=p_status,stop_reason=p_reason;
  update helpeat_night_now.settings set enabled=false;
  perform cron.unschedule('helpeat-night-immediate-20261222');
  delete from vault.secrets where name='helpeat-night-immediate-20261222';
end;
$$;

create function helpeat_night_now.drive()
returns void language plpgsql set search_path='' as $$
declare at timestamptz:=statement_timestamp();
declare started timestamptz;
declare c helpeat_night_now.recipe;
declare r helpeat_night_now.results;
declare cfg helpeat_night_now.settings;
declare day date;
declare action text;
declare head uuid;
declare published uuid;
declare phase_error text;
declare targeted integer;
begin
  if not pg_try_advisory_xact_lock(39724731) then return; end if;
  select * into strict c from helpeat_night_now.recipe for update;
  select * into strict cfg from helpeat_night_now.settings;
  perform helpeat_night_now.collect_responses();
  if c.status not in ('ready','running') then return; end if;
  if at>=c.expires_at or cfg.requests>=200 then
    perform helpeat_night_now.stop('failed','recipe duration or dispatch cap reached'); return;
  end if;
  begin
    select n.release into head from helpeat_night_now_native.helpeat_outing_national_active n;
    if not exists(select from helpeat_night_now.results where step=c.step) then
      if c.status='ready' then
        update helpeat_night_now.recipe set status='running',started_at=at,step_at=at;
      else
        update helpeat_night_now.recipe set step_at=at;
      end if;
      insert into helpeat_night_now.results(step,started_at,candidates,predecessor,checkpoint_before)
        values(c.step,at,case c.step when 1 then 250 when 2 then 50 else 0 end,head,helpeat_night_now.checkpoint());
      if c.step=3 then
        if helpeat_night_now.tick(at)<>'empty' then raise exception 'The empty queue did not stop before dispatch'; end if;
        update helpeat_night_now.results set empty_exit=true where step=3;
      end if;
      select count(*) into targeted from helpeat_night_now.fixture where c.step<>2 or modified;
      if targeted<>(case when c.step=2 then 50 else 250 end) then raise exception 'Fixture size incorrect'; end if;
      perform helpeat_night_now.mark(venue,1) from helpeat_night_now.fixture where c.step<>2 or modified;
    end if;
    select * into strict r from helpeat_night_now.results where step=c.step;
    if c.step=2 and r.guarded_missing_object is null and exists(
      select from helpeat_night_now_store.releases m where m.publication=cfg.draft and m.ready
    ) then
      perform helpeat_night_now.reject_partial(cfg.draft,r.predecessor,at);
    end if;
    started:=clock_timestamp();
    action:=helpeat_night_now.tick(at);
    insert into helpeat_night_now.ticks values(at,c.step,action,extract(epoch from clock_timestamp()-started)*1000);
    if action in ('blocked','blocked_venue','blocked_fragment') then
      perform helpeat_night_now.stop('failed',action); return;
    end if;

    day:=helpeat_night_now.night(at);
    select e.active into published from helpeat_night_now_native.helpeat_outing_national_event e
      where e.service_day=day and e.status='published';
    if c.step=3 then
      if published is not null then raise exception 'Identical material published a new catalogue'; end if;
      if action<>'empty' then return; end if;
      if (select release from helpeat_night_now_native.helpeat_outing_national_active) is distinct from r.predecessor
        or (select requests from helpeat_night_now.settings)<> (r.checkpoint_before->>'requests')::bigint then
        raise exception 'Identical material changed the active catalogue or invoked Edge';
      end if;
      update helpeat_night_now.results set finished_at=clock_timestamp(),checkpoint_after=helpeat_night_now.checkpoint() where step=3;
      perform helpeat_night_now.stop('done',null); return;
    end if;
    if published is null then return; end if;

    update helpeat_night_now.results q set publication=published,finished_at=clock_timestamp(),
      fr=(select count(*) from helpeat_night_now_store.entries where publication=published and language='fr'),
      vi=(select count(*) from helpeat_night_now_store.entries where publication=published and language='vi'),
      all_objects_present=helpeat_night_now_store.objects_present(published),
      objects=(select count(*) from (select distinct unnest(array[index_sha,discovery_sha,detail_sha])
        from helpeat_night_now_store.entries where publication=published) a),
      reused_objects=(select count(*) from (
        select unnest(array[index_sha,discovery_sha,detail_sha]) from helpeat_night_now_store.entries where publication=published
        intersect select unnest(array[index_sha,discovery_sha,detail_sha]) from helpeat_night_now_store.entries where publication=r.predecessor
      ) a),
      reused_venues=case when c.step=2 then 250-(select count(*) from helpeat_night_now_native.helpeat_outing_national_work where release=published) end,
      resumed_venues=(select count(*) from helpeat_night_now_native.helpeat_outing_national_work where release=published and attempts>1),
      pinned_previous=(r.predecessor is null or (helpeat_night_now_native.helpeat_outing_national_generation(r.predecessor,at)).id=r.predecessor),
      checkpoint_after=helpeat_night_now.checkpoint()
      where q.step=c.step returning * into r;
    if r.fr<>250 or r.vi<>250 or not r.all_objects_present or not r.pinned_previous
      or c.step=2 and (r.reused_venues<>200 or r.reused_objects<1 or r.resumed_venues<1
        or r.guarded_missing_object is distinct from true or r.guarded_missing_language is distinct from true) then
      raise exception 'Publication qualification failed';
    end if;
    update helpeat_night_now.recipe set step=c.step+1,step_at=at;
  exception when others then
    phase_error:=sqlstate||':'||left(sqlerrm,320);
    insert into helpeat_night_now.ticks values(at,c.step,coalesce(action,'error'),0,phase_error);
    perform helpeat_night_now.stop('failed',phase_error);
  end;
end;
$$;

revoke all on all functions in schema helpeat_night_now from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
