-- Read-only capture. Compile the result into the isolated D projection.
begin isolation level repeatable read read only;
set local statement_timeout = '25s';

with cleanup as materialized (
  select distinct x.establishment_id
  from private.helpeat_menu_cleanup_batches b
  cross join lateral private.helpeat_menu_cleanup_ready(b.id) x
  where b.active and x.outing_menu <> '{}'::jsonb
), publications as materialized (
  select e.id, t.scope, t.published_id, t.published_source_run
  from public.establishments e
  join private.menu_dish_ai_targets t
    on t.establishment_id = e.id and t.scope = private.dish_scope(e.id)
  join private.menu_dish_ai_runs r
    on r.id = t.published_id and r.place_id = e.place_id and r.status = 'succeeded'
    and r.contract = 'menu-dish-ai-v14'
  where e.active and t.published_source_run is not null
    and not exists (select from cleanup c where c.establishment_id = e.id)
), evidence as materialized (
select p.id as "establishmentId",
  p.published_id as "publicationId", coalesce(proofs.offers, '[]'::jsonb) as offers
from publications p
cross join lateral (
  select jsonb_agg(jsonb_build_object(
    'dishId', o.dish_id,
    'display', o.offer->'display',
    'variantOf', o.offer#>>'{variantOf,name}',
    'originals', rows.items
  ) order by o.offer->'rows', o.dish_id) as offers
  from private.menu_v14_published_offers(p.scope) o
  cross join lateral (
    select jsonb_agg(jsonb_build_object(
      'row', ev.source_row, 'name', ev.original->>'name', 'category', ev.original->>'category'
    ) order by ev.source_row) as items
    from private.dish_menu_evidence ev
    where ev.scope = p.scope and ev.run_id = p.published_source_run
      and ev.dish_id = o.dish_id and ev.decision = 'associated'
      and (o.offer->'rows') @> jsonb_build_array(ev.source_row)
  ) rows
  where rows.items is not null
) proofs
)
select statement_timestamp() as observed_at,
  current_setting('transaction_read_only') as read_only,
  c.source as catalogue_source, c.revision as catalogue_revision, c.catalogue,
  coalesce((select jsonb_agg(to_jsonb(e) order by e."establishmentId") from evidence e),'[]'::jsonb) as evidence
from public.helpeat_outing_catalog_timed('vi') c;

rollback;
