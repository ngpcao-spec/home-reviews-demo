-- One cycle in the 1,000-venue shadow on 24 December, Vietnam time.
-- The existing night of 23 December uses different functions and jobs.
do $$ begin
  if not exists(select from private.helpeat_test_identity where project_ref='jyymmmbzfdxyhocucarv')
    or not exists(select from helpeat_storage_final.rehearsal where service_day='2026-12-24'
      and midnight='2026-12-23 17:00:00+00'::timestamptz and midnight>statement_timestamp())
    or coalesce(current_setting('cron.timezone',true),'GMT') not in ('GMT','UTC','Etc/UTC','Etc/GMT') then
    raise exception 'Wrong rehearsal project, date or Cron timezone';
  end if;
end $$;

select cron.schedule('helpeat-storage-final-prepare','46,48,50,52,54 16 23 12 *',
  'select helpeat_storage_final.stage(statement_timestamp(),500)');
select cron.schedule('helpeat-storage-final-before','57 16 23 12 *',
  $$select helpeat_storage_final.dispatch(statement_timestamp(),'before')$$);
select cron.schedule('helpeat-storage-final-before-collect','58,59 16 23 12 *',
  'select helpeat_storage_final.collect(statement_timestamp())');
select cron.schedule('helpeat-storage-final-midnight','0 17 23 12 *',
  $$select helpeat_storage_final.activate(statement_timestamp()) from helpeat_storage_final.rehearsal
    where statement_timestamp()>=midnight and statement_timestamp()<midnight+interval '1 minute'$$);
select cron.schedule('helpeat-storage-final-after','1,3 17 23 12 *',
  $$select helpeat_storage_final.read_after(statement_timestamp());
    select helpeat_storage_final.dispatch(statement_timestamp(),'after')$$);
select cron.schedule('helpeat-storage-final-after-collect','2,4,6 17 23 12 *',
  'select helpeat_storage_final.collect(statement_timestamp())');
select cron.schedule('helpeat-storage-final-stop','8 17 23 12 *',
  $$select cron.unschedule(j.jobid) from cron.job j cross join helpeat_storage_final.rehearsal r
    where statement_timestamp()>=r.midnight+interval '8 minutes' and statement_timestamp()<r.midnight+interval '10 minutes'
      and j.jobname in ('helpeat-storage-final-prepare','helpeat-storage-final-before','helpeat-storage-final-before-collect',
        'helpeat-storage-final-midnight','helpeat-storage-final-after','helpeat-storage-final-after-collect','helpeat-storage-final-stop')$$);
