begin;
set local lock_timeout='500ms';
set local statement_timeout='6s';
do $$
begin
  if current_setting('cron.timezone',true) is distinct from 'GMT' then
    raise exception 'Verify the Cron timezone before scheduling Helpeat';
  end if;
  if (select count(*) from pg_trigger t join pg_proc p on p.oid=t.tgfoid
      join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='helpeat_nightly' and t.tgenabled='O' and not t.tgisinternal)<>16
    or not exists(select from helpeat_nightly.settings where source_ready and not enabled and draft is null
      and bootstrap_expected>0 and global_source_stamp is not null and dictionary_stamp is not null)
    or not exists(select from storage.buckets where id='helpeat-outing-regional-v2' and not public)
    or exists(select from cron.job where jobname='helpeat-outing-night-storage-v1') then
    raise exception 'Nightly startup conditions are incomplete';
  end if;
end;
$$;
select cron.schedule('helpeat-outing-night-storage-v1','* 17-22 * * *',
  $job$select helpeat_nightly.production_tick();$job$);
update helpeat_nightly.settings set enabled=true where singleton;
commit;
