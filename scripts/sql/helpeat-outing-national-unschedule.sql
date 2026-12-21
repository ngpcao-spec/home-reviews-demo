select cron.unschedule(jobid) from cron.job where jobname in (
  'helpeat-outing-national-activate','helpeat-outing-national-prune'
);
