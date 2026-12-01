-- Apply only after the manual-report lifecycle migration and worker are live.
-- Existing jobs #9, #36 and #37 keep their schedules and commands.
begin;

select cron.schedule(
  'home-reviews-manual-report-cleanup-catchup-v1',
  '11,41 * * * *',
  'set role service_role; select public.wake_due_manual_report_cleanup();'
);

-- Preserve expiry of review-analysis working data independently of report
-- progression. Its function no longer scans historical report attempts.
select cron.schedule(
  'home-reviews-shared-review-jev-expiry-v1',
  '2-59/6 * * * *',
  'set role service_role; select private.cleanup_shared_jev();'
);

commit;
