import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

function replaceOnce(source, search, replacement) {
  const position = source.indexOf(search)
  if (position < 0 || source.indexOf(search, position + search.length) >= 0) {
    throw Error('Live catalogue SQL contract changed around: ' + search)
  }
  return source.slice(0, position) + replacement + source.slice(position + search.length)
}

const digest = source => createHash('md5').update(source).digest('hex')

export function commonRepair(definitions) {
  const required = [
    'private.helpeat_build_catalog_projection(uuid[])',
    'private.helpeat_v14_offer_facts(text)',
    'private.helpeat_common_build_menus(uuid[],boolean)',
    'private.helpeat_common_enqueue()',
  ]
  const [daily, prices, common, enqueue] = required.map(signature => {
    const record = definitions.find(item => item.signature === signature)
    if (!record?.definition || (record.digest && record.digest !== digest(record.definition))) {
      throw Error('Invalid live function snapshot: ' + signature)
    }
    return record.definition
  })
  const guard = required.map((signature, i) =>
    `  if md5(pg_get_functiondef('${signature}'::regprocedure)) is distinct from '${digest([daily,prices,common,enqueue][i])}' then
    raise exception 'Live catalogue source changed: ${signature}' using errcode='55000';
  end if;`).join('\n')

  const canonicalPrices = replaceOnce(replaceOnce(prices,
    'CREATE OR REPLACE FUNCTION private.helpeat_v14_offer_facts(p_scope text)',
    'CREATE FUNCTION private.helpeat_v14_offer_facts_from_rows(p_offers jsonb)'),
  'from private.menu_v14_published_offers(p_scope)',
  "from jsonb_to_recordset(p_offers) as source(dish_id uuid,offer jsonb)")
  const canonicalDaily = replaceOnce(replaceOnce(replaceOnce(daily,
    'CREATE OR REPLACE FUNCTION private.helpeat_build_catalog_projection(p_ids uuid[])',
    'CREATE FUNCTION private.helpeat_daily_catalogue_core(p_ids uuid[], p_offer_facts jsonb)'),
  'private.helpeat_v14_offer_facts(s.scope) as facts',
  'coalesce(p_offer_facts->s.scope, private.helpeat_v14_offer_facts(s.scope)) as facts'),
  "return private.helpeat_add_review_ratings(private.helpeat_menu_cleanup_read(\n    jsonb_build_object('source', 'HOME Reviews', 'version', 1, 'restaurants', result), 'daily'));",
  "return private.helpeat_menu_cleanup_read(\n    jsonb_build_object('source', 'HOME Reviews', 'version', 1, 'restaurants', result), 'daily');")

  const start = common.indexOf('  ), places as materialized (')
  const end = common.indexOf('  ), outing_cards as (', start)
  if (start < 0 || end < 0) throw Error('Common Daily CTEs could not be isolated')
  const shared = replaceOnce(
    common.slice(0,start)+`  ), offer_groups as (
    select scope, jsonb_agg(jsonb_build_object('dish_id',dish_id,'offer',offer)) as rows
    from offers where p_daily group by scope
  ), daily_facts as (
    select coalesce(jsonb_object_agg(s.scope,private.helpeat_v14_offer_facts_from_rows(g.rows)),'{}'::jsonb) as facts
    from scopes s left join offer_groups g using(scope) where p_daily
`+common.slice(end),
    common.slice(common.indexOf('  ), daily_ready as materialized ('),common.indexOf('  ), outing_ready as materialized (')),
    `  ), daily_ready as materialized (
    select case when p_daily then private.helpeat_daily_catalogue_core(p_ids,facts)
      else '{"restaurants":[]}'::jsonb end data
    from daily_facts
`)
  const imageTargets = replaceOnce(enqueue,
    '        join private.menu_dish_ai_targets t on t.scope = p.scope\n      union select t.establishment_id from changed c',
    `        join private.menu_dish_ai_targets t on t.scope = p.scope
      union select t.establishment_id from changed c
        join private.published_menu_restaurant_specialties p on p.dish_id = c.dish_id
        join private.menu_dish_ai_targets t on t.scope = p.scope
      union select t.establishment_id from changed c
        join private.current_named_restaurant_specialties p on p.dish_id = c.dish_id
        join private.menu_dish_ai_targets t on t.scope = p.scope
      union select t.establishment_id from changed c`)

  return `begin;
set local lock_timeout='3s';
do $guard$
begin
${guard}
  if exists(select 1 from private.helpeat_common_rollout where daily_active or outing_active) then
    raise exception 'Catalogue repair requires both shadow readers to be inactive' using errcode='55000';
  end if;
end;
$guard$;

${canonicalPrices.trimEnd()};
revoke all on function private.helpeat_v14_offer_facts_from_rows(jsonb) from public,anon,authenticated,service_role;

create or replace function private.helpeat_v14_offer_facts(p_scope text)
returns jsonb language sql stable set search_path='' as $function$
  select private.helpeat_v14_offer_facts_from_rows(jsonb_agg(jsonb_build_object('dish_id',o.dish_id,'offer',o.offer)))
  from private.menu_v14_published_offers(p_scope) o;
$function$;

${canonicalDaily.trimEnd()};
revoke all on function private.helpeat_daily_catalogue_core(uuid[],jsonb) from public,anon,authenticated,service_role;

create or replace function private.helpeat_build_catalog_projection(p_ids uuid[])
returns jsonb language plpgsql stable set search_path='' as $function$
begin
  return private.helpeat_add_review_ratings(private.helpeat_daily_catalogue_core(p_ids,null));
end;
$function$;

${shared.trimEnd()};
${imageTargets.trimEnd()};

-- The same worker will rebuild both phases in separate transactions.
-- Queued source events remain available until their version is acknowledged.
update private.helpeat_common_publication set reconciled_at=null,reports_reconciled_at=null;
commit;
`
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input,output] = process.argv.slice(2)
  if (!input || !output) throw Error('Usage: node scripts/prepare-helpeat-common-repair.mjs <live definitions JSON> <new repair SQL>')
  writeFileSync(output,commonRepair(JSON.parse(readFileSync(input,'utf8'))),{flag:'wx'})
}
