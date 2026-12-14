-- A valid frozen corpus already authorizes the batch.
do $migration$
declare
  definition text := pg_get_functiondef('public.retention_batch_allowed(uuid)'::regprocedure);
  live_check constant text := $check$(sc.stale or sc.fingerprint<>public.review_corpus_fingerprint(b.establishment_id)) and not private.report_frozen_allowed(b.current_source_run_id)$check$;
begin
  perform set_config('lock_timeout', '2s', true);
  if length(definition) - length(replace(definition, live_check, '')) <> length(live_check) then
    raise exception 'JEV_FROZEN_CORPUS_GUARD_DRIFT';
  end if;

  execute replace(definition, live_check, $check$(case
    when private.report_frozen_allowed(b.current_source_run_id) then false
    else sc.stale or sc.fingerprint<>public.review_corpus_fingerprint(b.establishment_id)
  end)$check$);
end;
$migration$;
