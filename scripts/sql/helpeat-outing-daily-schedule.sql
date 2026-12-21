-- Explicit opt-in. Run as the publication owner in an isolated project first.
-- Vault must contain helpeat_outing_daily_worker_url (full function URL,
-- without a query string) and helpeat_outing_daily_worker_token (32+ chars).
begin;

do $$
begin
  if coalesce(current_setting('cron.timezone',true),'GMT') not in ('GMT','UTC','Etc/UTC','Etc/GMT') then
    raise exception 'This schedule uses UTC';
  end if;
  if not exists(select from vault.decrypted_secrets
    where name='helpeat_outing_daily_worker_url' and decrypted_secret ~ '^https://[^?]+/functions/v1/helpeat-outing-daily-prepare$')
    or not exists(select from vault.decrypted_secrets
      where name='helpeat_outing_daily_worker_token' and length(decrypted_secret)>=32) then
    raise exception 'Configure the dedicated publication worker in Vault first';
  end if;
end;
$$;

-- Capture once at 23:46 Vietnam. Each subsequent tick can distribute up
-- to four independent compilation parts from that durable capture.
select cron.schedule('helpeat-outing-daily-capture','46 16 * * *',$job$
  select net.http_post(
    url:=(select decrypted_secret from vault.decrypted_secrets where name='helpeat_outing_daily_worker_url')||'?mode=capture',
    headers:=jsonb_build_object('content-type','application/json','authorization','Bearer '||
      (select decrypted_secret from vault.decrypted_secrets where name='helpeat_outing_daily_worker_token')),
    timeout_milliseconds:=120000
  )
$job$);
select cron.schedule('helpeat-outing-daily-compile','47-57 16 * * *',$job$
  select net.http_post(
    url:=(select decrypted_secret from vault.decrypted_secrets where name='helpeat_outing_daily_worker_url')||'?mode=compile',
    headers:=jsonb_build_object('content-type','application/json','authorization','Bearer '||
      (select decrypted_secret from vault.decrypted_secrets where name='helpeat_outing_daily_worker_token')),
    timeout_milliseconds:=30000
  )
  from (select 1 from private.helpeat_outing_daily_pending_parts(statement_timestamp()) limit 4) pending
$job$);
select cron.schedule('helpeat-outing-daily-assemble','58,59 16 * * *',
  'select private.helpeat_outing_daily_assemble_at(statement_timestamp())');
select cron.schedule('helpeat-outing-daily-activate','0 17 * * *',
  'select private.helpeat_outing_daily_activate_at(statement_timestamp())');
select cron.schedule('helpeat-outing-daily-prune','11 17 * * *',
  'select private.helpeat_outing_daily_prune()');

commit;
