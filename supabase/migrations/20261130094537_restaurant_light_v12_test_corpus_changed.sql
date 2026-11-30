begin;

-- Keep the existing catalogue and production RPC. Only the preview gets the
-- ordered report candidates, which the engine validates before using a score.
create function public.restaurant_light_v12_test_source(p_organization uuid, p_language text)
returns jsonb language sql stable security invoker set search_path=''
as $$
  with base as materialized (
    select public.restaurant_light_v12_source(p_organization,p_language) as catalogue
  )
  select jsonb_set(base.catalogue,'{restaurants}',coalesce((
    select jsonb_agg(
      (venue.value - 'score' - 'sheet') || jsonb_build_object('reportSheets',coalesce(reports.items,'[]'::jsonb))
      order by venue.ordinality
    )
    from jsonb_array_elements(base.catalogue->'restaurants') with ordinality as venue(value,ordinality)
    join public.establishments e on e.id=(venue.value->>'id')::uuid
    left join lateral (
      select jsonb_agg(jsonb_build_object('score',s.global_score,'sheet',jsonb_build_object(
        'establishment_id',s.establishment_id,'organization_id',s.organization_id,
        'language',s.language,'report_id',s.report_id,'source_run_id',s.source_run_id,
        'report_generated_at',s.report_generated_at,'calculation_version',s.calculation_version,
        'stale',s.stale,'stale_reason',s.stale_reason,'corpus',s.corpus,'metadata',s.metadata,
        'report_sections',s.report_sections,'calculation_text',s.calculation::text,
        'publication',jsonb_build_object(
          'report_id',p.report_id,'source_run_id',p.source_run_id,'organization_id',p.organization_id,
          'establishment_id',p.establishment_id,'language',p.language,'scope',p.scope,
          'stale',p.stale,'stale_reason',p.stale_reason,'generated_at',p.generated_at,
          'derived',p.document->'derived_report','evidence_bindings',p.evidence_bindings,
          'source_bindings',(select coalesce(jsonb_agg(jsonb_build_object('id',binding->'id')),'[]'::jsonb)
            from jsonb_array_elements(case when jsonb_typeof(p.source_bindings)='array'
              then p.source_bindings else '[]'::jsonb end) binding)
        )
      )) order by s.report_generated_at desc nulls last,(s.language=p_language) desc,s.language,s.report_id) as items
      from public.restaurant_recommendation_sheets s
      join public.current_report_publications p on p.report_id=s.report_id and p.source_run_id=s.source_run_id
        and p.establishment_id=s.establishment_id and p.organization_id=s.organization_id and p.language=s.language
        and p.generated_at=s.report_generated_at
      where s.establishment_id=e.id and s.organization_id=e.organization_id
        and (not s.stale or s.stale_reason='CORPUS_CHANGED')
        and (not p.stale or p.stale_reason='CORPUS_CHANGED')
    ) reports on true
  ),'[]'::jsonb))
  from base;
$$;

revoke all on function public.restaurant_light_v12_test_source(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.restaurant_light_v12_test_source(uuid,text) to service_role;

notify pgrst,'reload schema';
commit;
