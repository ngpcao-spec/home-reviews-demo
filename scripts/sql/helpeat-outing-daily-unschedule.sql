-- After disabling HELPEAT_OUTING_FAST_READ, pause the independent publisher.
-- Preserves staged and published data, and all pre-existing jobs.
select cron.unschedule(jobid) from cron.job where jobname in (
  'helpeat-outing-daily-capture','helpeat-outing-daily-compile','helpeat-outing-daily-assemble',
  'helpeat-outing-daily-activate','helpeat-outing-daily-prune'
);
