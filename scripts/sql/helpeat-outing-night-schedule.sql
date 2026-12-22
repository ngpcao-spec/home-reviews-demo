-- Install only in an authorized target. Does not enable dispatch or change
-- any existing job. The database and Edge both enforce the night window.
select cron.schedule('helpeat-outing-night-storage-v1','* 17-22 * * *',
  $job$select helpeat_nightly.tick(statement_timestamp());$job$);
