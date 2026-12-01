CREATE OR REPLACE FUNCTION public.read_current_report_publication(p_establishment uuid, p_language text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with pub as (select * from public.current_report_publications where establishment_id=p_establishment and language=p_language),
 live as (
  select b, r.id,coalesce(nullif(r.original_text,''),r.text) original,
   (select candidate from (select coalesce(nullif(r.original_text,''),r.text) candidate union all select r.text union all
    select translated_text from public.review_translations where review_id=r.id and language in('fr','vi')) x
    where encode(extensions.digest(candidate,'sha256'),'hex')=b->>'analysis_text_sha256' limit 1) analysis
  from pub p cross join lateral jsonb_array_elements(p.source_bindings) b
  left join public.reviews r on r.id=(b->>'id')::uuid and r.establishment_id=p.establishment_id and r.organization_id=p.organization_id
   and r.published_at<=now()
 ), available as (
  select b||jsonb_build_object('original_text',original,'analysis_text',analysis) body from live
  where id is not null and analysis is not null and encode(extensions.digest(original,'sha256'),'hex')=b->>'original_text_sha256'
 ), availability as (
  select jsonb_build_object('review_id',b->>'id','available',exists(select 1 from available a where a.body->>'id'=b->>'id'),
   'reason',case when exists(select 1 from available a where a.body->>'id'=b->>'id') then null when id is null then 'review_removed' else 'review_changed' end) body from live
 ), evidence as (
  select e||jsonb_build_object('quote',(select a.body->>'analysis_text' from available a where a.body->>'id'=e->>'review_id' and a.body->>'analysis_text_sha256'=e->>'quote_sha256'),
   'available',exists(select 1 from available a where a.body->>'id'=e->>'review_id' and a.body->>'analysis_text_sha256'=e->>'quote_sha256')) body
  from pub p cross join lateral jsonb_array_elements(p.evidence_bindings) e
 )
 select jsonb_build_object('scope',p.scope||jsonb_build_object('stale',p.stale or exists(select 1 from availability a where a.body->>'available'='false')
  or p.scope->>'fingerprint' is distinct from (select fingerprint from public.review_corpus_states where establishment_id=p.establishment_id)),
  'row',p.document||jsonb_build_object('source_reviews',coalesce((select jsonb_agg(body) from available),'[]'),
   'controls',p.document->'controls'||jsonb_build_object('evidence',coalesce((select jsonb_agg(body) from evidence),'[]'),'source_availability',coalesce((select jsonb_agg(body) from availability),'[]')))) from pub p
$function$;

CREATE OR REPLACE FUNCTION public.check_parallel_protocol_comparison(b jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce(b->>'version'='jls-direct4-parallel-no-luna-v1'
 and b->>'max_luna_calls'='0' and b->>'max_sol_calls'='1' and b->>'max_apify_calls'='0' and b->>'automatic_retry'='false' and b->>'production_enabled'='false'
 and b->>'classification_configuration_sha256'='84e19915b4b01af0bca311790f5a531ae23984b2d4a8cbc7d6340417ff299651'
 and public.jls_restaurant_hash(b->'configuration'->'jev')=b->>'classification_configuration_sha256'
 and public.jls_restaurant_hash(b->'configuration')=b->>'configuration_sha256'
 and public.jls_restaurant_hash(b->'source_snapshot')=b->>'source_snapshot_sha256'
 and public.jls_restaurant_hash(b->'source_snapshot'->'reviews')=b->'source_snapshot'->>'source_reviews_sha256'
 and public.jls_restaurant_hash(b->'pending')=b->>'pending_sha256'
 and jsonb_array_length(b->'pending')=(b->>'max_jev_calls')::int
 and jsonb_array_length(b->'source_snapshot'->'reviews')=(b->'denominators'->>'source_reviews')::int
 and (b->'denominators'->>'analytical_reviews')::int+(b->'denominators'->>'textless_statistics_only')::int=(b->'denominators'->>'source_reviews')::int
 and b->'reference'->>'report_sha256'=public.jls_restaurant_hash(b->'frozen_report')
 and b->'frozen_report'->>'organization_id'=b->>'organization_id' and b->'frozen_report'->>'establishment_id'=b->>'establishment_id',false)
$function$;

CREATE OR REPLACE FUNCTION public.check_parallel_protocol(b jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
 select coalesce(case when b?'current_delivery' then
 b->>'production_enabled'='true' and b#>>'{current_delivery,version}'='jev-short-sol-compact-v2'
 and b#>>'{current_delivery,source_run_id}'=b#>>'{reference,historical_run_id}' and b#>>'{current_delivery,generation_id}'=b#>>'{reference,generation_id}'
 and b#>>'{frozen_report,ai_status}'='source_frozen'
 and exists(select 1 from public.report_generation_requests q where q.id=(b#>>'{current_delivery,request_id}')::uuid and q.source_run_id=(b#>>'{current_delivery,source_run_id}')::uuid and q.engine='jev_sol_v2' and q.organization_id=(b->>'organization_id')::uuid and q.establishment_id=(b->>'establishment_id')::uuid and q.authority_user_id=(b->>'authority_user_id')::uuid and q.language=b->>'language'
  and public.report_request_evidence_selector_matches(q.evidence_selector_version,q.evidence_selector_sha256,b#>'{configuration,evidence_selector}'))
 and (exists(select 1 from public.analysis_parallel_launch_preparations sealed where sealed.current_source_run_id=(b#>>'{current_delivery,source_run_id}')::uuid and sealed.authority_user_id=(b->>'authority_user_id')::uuid and sealed.organization_id=(b->>'organization_id')::uuid and sealed.body=b) or public.check_parallel_protocol_comparison(jsonb_set(b,'{production_enabled}','false')))
 else public.check_parallel_protocol_comparison(b) end,false);
$function$;

CREATE OR REPLACE FUNCTION private.retention_bind_scope()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.historical_report_runs;m jsonb;p public.review_corpus_policy;begin
 select * into p from public.review_corpus_policy where id for share;
 if p.paused then raise exception 'RETENTION_TRANSITION_ACTIVE';end if;
 if not p.enabled then return new;end if;
 if new.engine<>'jev_sol_v2' or new.jev_transport<>'batch_initial_v1' then raise exception 'RETAINED_BATCH_PIPELINE_REQUIRED';end if;
 select * into r from public.historical_report_runs where id=new.source_run_id;m=r.snapshot->'retention';
 if m is null or m->>'epoch'<>p.epoch::text then raise exception 'FROZEN_RECENT_CORPUS_REQUIRED';end if;
 insert into public.report_corpus_scopes(source_run_id,organization_id,establishment_id,policy_epoch,as_of,cutoff,review_ids,review_count,period_start,period_end,fingerprint)
 values(r.id,r.organization_id,r.establishment_id,p.epoch,(m->>'as_of')::timestamptz,(m->>'cutoff')::timestamptz,
  array(select x::uuid from jsonb_array_elements_text(m->'review_ids') x),(m->>'review_count')::int,(m->>'period_start')::timestamptz,(m->>'period_end')::timestamptz,m->>'fingerprint');return new;
end $function$;
