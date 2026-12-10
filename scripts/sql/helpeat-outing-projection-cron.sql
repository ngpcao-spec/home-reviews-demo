-- Optional scheduler for an isolated Supabase installation with pg_cron.
-- Daily's existing catalogue job runs on even minutes.
select cron.schedule('helpeat-outing-projection', '1-59/2 * * * *',
  'select private.helpeat_outing_refresh()');
