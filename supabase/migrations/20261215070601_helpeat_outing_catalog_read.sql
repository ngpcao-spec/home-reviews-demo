CREATE OR REPLACE FUNCTION public.helpeat_outing_d_catalog(p_language text, p_algorithm text)
 RETURNS TABLE(catalogue json, revision bigint, source text, sql_ms double precision, basis text, observed_at timestamp with time zone, culinary jsonb, evidence jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  started timestamptz := clock_timestamp();
  base record;
  bindings jsonb;
  proof_key text;
  compiled jsonb;
  missing jsonb;
begin
  if p_language is null or p_language not in ('vi', 'fr')
    or p_algorithm is null or p_algorithm !~ '^menu-v14-d-[0-9]+$' then
    raise exception 'Invalid outing catalogue arguments' using errcode = '22023';
  end if;

  select * into strict base from public.helpeat_outing_catalog_timed(p_language);

  with venues as materialized (
    -- Read the menu fields in a single pass over the outings catalogue.
    select venue.id, venue.name, venue."dishSpecialty", venue.specialties,
      venue."categoryLabels", venue."menuCleanupPilot", venue.menu
    from json_to_recordset(base.catalogue->'restaurants') as venue(
      id uuid, name jsonb, "dishSpecialty" jsonb, specialties jsonb,
      "categoryLabels" jsonb, "menuCleanupPilot" jsonb, menu jsonb
    )
  ), cleanup as materialized (
    select distinct x.establishment_id
    from private.helpeat_menu_cleanup_batches b
    cross join lateral private.helpeat_menu_cleanup_ready(b.id) x
    where b.active and x.outing_menu <> '{}'::jsonb
  ), publications as materialized (
    select e.id as establishment_id, t.scope, t.published_id as publication_id,
      t.published_source_run as source_run, t.xmin::text as target_version
    from venues v
    join public.establishments e on e.id=v.id and e.active
    join private.menu_dish_ai_targets t on t.establishment_id=e.id and t.scope=private.dish_scope(e.id)
    join private.menu_dish_ai_runs r on r.id=t.published_id and r.place_id=e.place_id
      and r.status='succeeded' and r.contract='menu-dish-ai-v14'
    where t.published_source_run is not null
      and not exists (select from cleanup c where c.establishment_id=e.id)
  )
  select coalesce((select jsonb_agg(to_jsonb(p) order by p.establishment_id) from publications p),'[]'::jsonb),
    md5(jsonb_build_array(p_algorithm,
      (select jsonb_agg(jsonb_build_array(v.id,v.name,v."dishSpecialty",
        v.specialties,v."categoryLabels",v."menuCleanupPilot",
        case when jsonb_typeof(v."menuCleanupPilot") is distinct from 'object' then v.menu end
      ) order by v.id) from venues v),
      (select jsonb_agg(to_jsonb(p) order by p.establishment_id) from publications p),
      -- A manual association or reviewed variant can change proof without
      -- changing the visible menu label or the classification run ID.
      (select string_agg(ev.xmin::text,',' order by p.establishment_id,ev.source_row)
        from publications p join private.dish_menu_evidence ev on ev.scope=p.scope and ev.run_id=p.source_run),
      (select string_agg(a.xmin::text,',' order by p.establishment_id,a.dish_id)
        from publications p join private.restaurant_dishes a on a.scope=p.scope),
      (select string_agg(v.xmin::text,',' order by p.establishment_id,v.source_row,v.classification_id,v.dish_id)
        from publications p join private.menu_v14_variant_reviews v on v.scope=p.scope and v.source_run=p.source_run)
    )::text)
  into bindings, proof_key;

  select p.culinary into compiled from private.helpeat_outing_d_publication p
    where p.language=p_language and p.basis=proof_key;

  if compiled is null then
    select coalesce(jsonb_agg(jsonb_build_object('establishmentId',p.establishment_id,
      'publicationId',p.publication_id,'offers',coalesce(proofs.items,'[]'::jsonb)) order by p.establishment_id),'[]'::jsonb)
    into missing
    from jsonb_to_recordset(bindings) p(establishment_id uuid,scope text,publication_id uuid,source_run text)
    cross join lateral (
      select jsonb_agg(jsonb_build_object('dishId',o.dish_id,'display',o.offer->'display',
        'variantOf',o.offer#>>'{variantOf,name}','originals',proof_rows.items) order by o.offer->'rows',o.dish_id) items
      from private.menu_v14_published_offers(p.scope) o
      cross join lateral (
        select jsonb_agg(jsonb_build_object('row',ev.source_row,'name',ev.original->>'name',
          'category',ev.original->>'category') order by ev.source_row) items
        from private.dish_menu_evidence ev
        where ev.scope=p.scope and ev.run_id=p.source_run and ev.dish_id=o.dish_id
          and ev.decision='associated' and (o.offer->'rows') @> jsonb_build_array(ev.source_row)
      ) proof_rows
      where proof_rows.items is not null
    ) proofs;
  end if;

  return query select base.catalogue,base.revision,base.source,
    extract(epoch from clock_timestamp()-started)::double precision*1000,
    proof_key,statement_timestamp(),compiled,missing;
end;
$function$;
