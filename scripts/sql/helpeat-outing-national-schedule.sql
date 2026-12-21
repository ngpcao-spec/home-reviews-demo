-- Opt in only in the authorized isolated environment. A separately timed
-- maintenance client captures the source at 23:46 in Vietnam and prepares
-- the captured release. These jobs only switch the pointer and reclaim data.
begin;
do $$
begin
  if coalesce(current_setting('cron.timezone',true),'GMT') not in ('GMT','UTC','Etc/UTC','Etc/GMT') then
    raise exception 'The outing publication schedule uses UTC';
  end if;
end $$;
select cron.schedule('helpeat-outing-national-activate','0 17 * * *',
  'select private.helpeat_outing_national_activate(statement_timestamp())');
select cron.schedule('helpeat-outing-national-prune','11 17 * * *',
  'select private.helpeat_outing_national_prune(250)');
commit;
