begin;
set local lock_timeout = '5s';

-- Report selection is a snapshot read. Ingestion and maintenance continue to
-- own review retention. Keep the fingerprint compatible with live freshness.
create or replace function public.freeze_recent_review_source(
  p_establishment uuid, p_organization uuid, p_language text, p_as_of timestamptz
) returns jsonb language plpgsql set search_path = '' as $$
declare
  policy public.review_corpus_policy;
  establishment jsonb;
  frozen_rows jsonb;
  scope jsonb;
  sample_rating numeric;
  has_text boolean;
begin
  if current_user <> 'service_role' and not private.automatic_report_context(p_establishment) then
    raise exception 'FORBIDDEN';
  end if;
  select * into policy from public.review_corpus_policy where id for share;
  if not found or policy.paused or not policy.enabled then
    raise exception 'RETENTION_TRANSITION_ACTIVE';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('recent-text-corpus:' || p_establishment::text, 0));
  select jsonb_build_object('id', e.id, 'organization_id', e.organization_id, 'name', e.name, 'created_at', e.created_at)
    into establishment from public.establishments e where e.id = p_establishment and e.organization_id = p_organization;
  if establishment is null then raise exception 'FORBIDDEN'; end if;

  with selected as materialized (
    select r.*, public.review_usable_text(r.original_text, r.text) is not null as usable
    from public.retained_review_ids(p_establishment, p_as_of) ids(id)
    join public.reviews r using (id) where r.organization_id = p_organization
  ), sources as (
    select r.*, t.rows as translations, t.fingerprint_rows as translation_fingerprints
    from selected r
    cross join lateral (
      select jsonb_agg(jsonb_build_object('id', t.id, 'language', t.language, 'translated_text', t.translated_text,
        'source_text_sha256', t.source_text_sha256, 'created_at', t.created_at, 'updated_at', t.updated_at) order by t.language) as rows,
        jsonb_agg(jsonb_build_object('language', t.language, 'text', t.translated_text, 'source_sha', t.source_text_sha256)
          order by t.language) filter (where t.language in ('fr', 'vi')) as fingerprint_rows
      from public.review_translations t where t.review_id = r.id
    ) t
  )
  select jsonb_agg(jsonb_build_object(
    'id', r.id, 'external_review_id', r.external_review_id, 'rating', r.rating,
    'original_text', case when r.usable then coalesce(nullif(r.original_text, ''), r.text) end,
    'original_language', r.original_language, 'text', case when r.usable then r.text end, 'published_at', r.published_at,
    'historical_import', r.historical_import, 'has_negative_feedback', r.has_negative_feedback, 'status', r.status,
    'review_detailed_rating', r.review_detailed_rating, 'review_context', r.review_context,
    'ai_status', r.ai_status, 'ai_suggested_reply', r.ai_suggested_reply, 'ai_suggested_reply_language', r.ai_suggested_reply_language,
    'reply_draft_text', r.reply_draft_text, 'reply_draft_language', r.reply_draft_language,
    'review_translations', coalesce(r.translations, '[]'),
    'review_reply_drafts', coalesce((select jsonb_agg(jsonb_build_object('language', d.language, 'ai_status', d.ai_status,
      'draft_text', d.draft_text, 'ai_suggested_reply', d.ai_suggested_reply))
      from public.review_reply_drafts d where d.review_id = r.id), '[]')) order by r.id),
    jsonb_build_object('epoch', policy.epoch, 'version', policy.version, 'selection', 'latest_published_reviews_v1',
      'as_of', p_as_of, 'cutoff', null, 'review_count', count(*), 'period_start', min(r.published_at), 'period_end', max(r.published_at),
      'review_ids', jsonb_agg(r.id order by r.id),
      'fingerprint', encode(extensions.digest(coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'rating', r.rating, 'review_detailed_rating', r.review_detailed_rating, 'review_context', r.review_context,
        'published_at', r.published_at, 'original_text', coalesce(nullif(r.original_text, ''), r.text),
        'original_language', r.original_language, 'translations', r.translation_fingerprints) order by r.id), '[]')::text, 'sha256'), 'hex')),
    avg(r.rating), bool_or(r.usable)
    into frozen_rows, scope, sample_rating, has_text from sources r;

  if frozen_rows is null then raise exception 'NO_REVIEWS_AVAILABLE'; end if;
  if not has_text then raise exception 'NO_TEXT_REVIEWS_AVAILABLE'; end if;
  return jsonb_build_object('analysis_version', 8, 'analysis_text_policy', 'account_google_or_original_v1',
    'retention', scope, 'retention_frozen_rows', frozen_rows,
    'retention_establishment', establishment || jsonb_build_object('rating', sample_rating, 'total_reviews', scope->'review_count'));
end
$$;

-- A deliberate retry does not reuse JEV results. It can still finish its own
-- sealed snapshot after rotation, within the existing report lifetime.
create function private.report_frozen_allowed(p_source uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.shared_jev_frozen_allowed(p_source) or exists (
    select 1 from public.report_corpus_scopes sc
    join public.historical_report_runs s on s.id = sc.source_run_id
    join public.report_generation_requests q on q.source_run_id = s.id
    join public.review_corpus_policy p on p.id
    join public.establishments e on e.id = s.establishment_id and e.organization_id = s.organization_id
    where s.id = p_source and q.engine = 'jev_sol_v2' and q.jev_transport = 'batch_initial_v1'
      and q.shared_jev_version is null and s.snapshot#>>'{retention,selection}' = 'latest_published_reviews_v1'
      and s.created_at + interval '24 hours' > clock_timestamp()
      and sc.policy_epoch = p.epoch and p.enabled and not p.paused and e.active
      and (e.review_reload_barrier_at is null or s.created_at >= e.review_reload_barrier_at)
      and not exists (select 1 from public.report_generation_abandonments a where a.source_run_id = s.id)
  )
$$;
revoke all on function private.report_frozen_allowed(uuid) from public, anon, authenticated;
grant execute on function private.report_frozen_allowed(uuid) to service_role;

do $migration$
declare
  target regprocedure;
  definition text;
  old text;
begin
  -- Keep shared_jev_source on its shared-only authorization.
  foreach target in array array[
    'private.retention_retire_source(uuid,text)'::regprocedure,
    'private.store_current_report_publication(jsonb,jsonb,timestamptz,boolean)'::regprocedure,
    'private.retention_publication_guard()'::regprocedure,
    'public.retention_batch_allowed(uuid)'::regprocedure
  ] loop
    definition := pg_get_functiondef(target);
    old := 'private.shared_jev_frozen_allowed(';
    if strpos(definition, old) = 0 then raise exception 'REPORT_FROZEN_GUARD_CHANGED %', target; end if;
    execute replace(definition, old, 'private.report_frozen_allowed(');
  end loop;

  definition := pg_get_functiondef('public.prepare_current_v2_protocol(uuid,jsonb,text)'::regprocedure);
  old := 'q.shared_jev_version is not null and dst.v->>''google_review_id''';
  if strpos(definition, old) = 0 then raise exception 'REPORT_FROZEN_IDENTITY_GUARD_CHANGED'; end if;
  execute replace(definition, old,
    '(q.shared_jev_version is not null or r.snapshot#>>''{retention,selection}'' = ''latest_published_reviews_v1'') and dst.v->>''google_review_id''');

  definition := pg_get_functiondef('public.read_current_report_publication(uuid,text)'::regprocedure);
  old := '(select fingerprint from public.review_corpus_states where establishment_id=p.establishment_id)';
  if strpos(definition, old) = 0 then raise exception 'REPORT_FRESHNESS_CHECK_CHANGED'; end if;
  execute replace(definition, old, 'public.review_corpus_fingerprint(p.establishment_id)');
end
$migration$;

commit;
