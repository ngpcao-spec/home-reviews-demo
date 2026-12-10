// Compose adapters for the isolated comparison from the pinned, existing SQL.
// Fail closed if builders change. Keep the domain expressions in one place.
export function commonCatalogBuilders(daily, outing) {
  const between = (source, start, end) => {
    const left=source.indexOf(start)
    const right=source.indexOf(end,left+start.length)
    if(left<0||right<0) throw Error('Catalogue SQL contract changed around '+start)
    return source.slice(left+start.length,right)
  }
  const roster = `
    from roster x
    cross join lateral (select (x.e).*) e
    cross join lateral (select (x.google).*) g
    cross join lateral (select (x.target).*) t
    cross join lateral (select (x.run).*) r
    cross join lateral (select (x.profile).*) p
  `
  const dailyPlaces = between(daily,'with places as materialized (','  ), v14_facts as materialized (')
  const dailyFrom = between(dailyPlaces,'      and r.contract', '    where r.result').includes('from private.menu_dish_ai_targets')
  if(!dailyFrom) throw Error('Daily roster contract changed')
  const rawDailyRoster=between(dailyPlaces,'    from private.menu_dish_ai_targets t','    where r.result')
  const dailyNamed=between(rawDailyRoster,'    left join private.current_named_restaurant_specialties','    left join private.google_place_profiles')
  const places=dailyPlaces.replace('    from private.menu_dish_ai_targets t'+rawDailyRoster,
    roster+'    left join private.current_named_restaurant_specialties'+dailyNamed)
    .replace('t.scope = private.dish_scope(e.id)','t.scope=x.scope and p_daily')
  const priceFacts='with facts as ('+between(daily,'  with facts as (','$$;').trim()
    .replace('private.menu_v14_published_offers(p_scope)','offers where scope=s.scope')
    .replace(/;$/,'')
  if(!priceFacts.includes('offers where scope=s.scope')) throw Error('Daily offer contract changed')
  const dailyFields=between(daily,"  select coalesce(jsonb_agg(jsonb_build_object(","  ) order by p.id), '[]'::jsonb)")
  let dailyJoins=between(daily,'  into result\n',';\n\n  return private.helpeat_add_review_ratings')
  dailyJoins=dailyJoins.replace('from private.restaurant_dishes a where a.scope=p.scope and a.enabled','from active_dishes a where a.scope=p.scope')
    .replace('from private.restaurant_dishes a\n          where a.scope=p.scope and a.dish_id=p.menu_specialty_id and a.enabled',
      'from active_dishes a\n          where a.scope=p.scope and a.dish_id=p.menu_specialty_id')
  const outingFields=between(outing,"'restaurants', coalesce(jsonb_agg(jsonb_build_object(",
    ") || case when run.contract='menu-dish-ai-v14'")
  const reports=between(outing,'    left join lateral (\n      select jsonb_agg(jsonb_build_object(\'score\'','    ) reports on true;')
  const helper=(name,replacement)=>'create function '+replacement+
    between(outing,'create function '+name,'$$;')+'$$;'
  const terms=helper('private.helpeat_outing_terms','private.helpeat_common_terms')
  const french=helper('private.helpeat_outing_french','private.helpeat_common_french')
  return `
${terms}
${french}

create function private.helpeat_common_build_menus(p_ids uuid[],p_daily boolean default true)
returns table(establishment_id uuid,place_id text,daily jsonb,outing jsonb,offer_scopes integer)
language sql stable set search_path='' set timezone='UTC' as $$
  with positions as materialized (
    select e,private.dish_scope(e.id) scope
    from public.establishments e where e.active and (p_ids is null or e.id=any(p_ids))
  ), roster as materialized (
    select e, (e).id id, s.scope, g as google, t as target, r as run, p as profile
    from positions s
    left join private.google_place_profiles g on g.establishment_id=(s.e).id
      and g.organization_id=(s.e).organization_id and g.profile#>>'{identity,cid}'=(s.e).google_id
      and g.profile#>>'{identity,place_id}'=(s.e).place_id
    left join private.menu_dish_ai_targets t on t.establishment_id=(s.e).id and t.scope=s.scope
    left join private.menu_dish_ai_runs r on r.id=t.published_id and r.status='succeeded' and r.place_id=(s.e).place_id
    left join private.restaurant_dish_profiles p on p.scope=s.scope
  ), scopes as materialized (
    select distinct scope from roster where (run).contract='menu-dish-ai-v14'
  ), offers as materialized (
    select s.scope,o.dish_id,o.offer from scopes s cross join lateral private.menu_v14_published_offers(s.scope) o
  ), active_dishes as materialized (
    select a.scope,a.dish_id,a.origin,n.name,n.aliases
    from (select distinct scope from roster) s join private.restaurant_dishes a on a.scope=s.scope and a.enabled
    join private.dish_names n on n.id=a.dish_id
  ), terms as (
    select o.scope,o.offer->'display' label from offers o
    union all
    select a.scope,jsonb_build_object('fr',a.name,'vi',a.name) from active_dishes a join scopes s using(scope)
      where not exists(select from offers o where o.scope=a.scope and o.dish_id=a.dish_id)
  ), v14_titles as (
    select s.scope,jsonb_build_object('menuCleanupPilot',jsonb_build_object(
      'fr',coalesce(jsonb_agg(label->'fr' order by label->>'fr') filter (where t.scope is not null),'[]'::jsonb),
      'vi',coalesce(jsonb_agg(label->'vi' order by label->>'vi') filter (where t.scope is not null),'[]'::jsonb))) payload
    from scopes s left join terms t using(scope) group by s.scope
  ), places as materialized (${places}
  ), v14_facts as materialized (
    select s.scope,(${priceFacts}) facts from scopes s where p_daily
  ), daily_cards as (
    select p.id,jsonb_build_object(${dailyFields}) payload
    ${dailyJoins}
  ), outing_cards as (
    select e.id,jsonb_build_object(${outingFields}) || coalesce(v14.payload,'{}'::jsonb) payload
    from roster x
    cross join lateral (select (x.e).*) e
    cross join lateral (select (x.google).*) g
    cross join lateral (select (x.run).*) run
    cross join lateral (select (x.profile).*) dish_profile
    left join v14_titles v14 on v14.scope=x.scope and run.contract='menu-dish-ai-v14'
    left join private.dish_names specialty on specialty.id=dish_profile.specialty_id and (
      exists(select from active_dishes a where a.scope=x.scope and a.dish_id=specialty.id)
      or (run.contract='menu-dish-ai-v14'
        and exists(select from offers o where o.scope=x.scope and private.dish_key(o.offer#>>'{variantOf,name}')=specialty.key)
        and not exists(select from private.restaurant_dishes a where a.scope=x.scope
          and a.dish_id=specialty.id and a.origin='manual' and not a.enabled))
    )
    left join lateral (
      select jsonb_agg(jsonb_build_object('name',a.name,'aliases',a.aliases) order by a.name) items
      from active_dishes a where a.scope=x.scope
    ) menu on true
  ), daily_ready as materialized (
    select case when p_daily then private.helpeat_menu_cleanup_read(jsonb_build_object(
      'source','HOME Reviews','version',1,'restaurants',coalesce(jsonb_agg(payload order by id),'[]'::jsonb)),'daily')
      else '{"restaurants":[]}'::jsonb end data
    from daily_cards
  ), outing_ready as materialized (
    select private.helpeat_menu_cleanup_read(jsonb_build_object(
      'restaurants',coalesce(jsonb_agg(payload order by id),'[]'::jsonb)),'outing') data from outing_cards
  ), daily_items as (
    select (v->>'id')::uuid id,v payload from daily_ready cross join lateral jsonb_array_elements(data->'restaurants') v
  )
  select r.id,(r.e).place_id,d.payload,v,(select count(*)::int from scopes)
  from outing_ready cross join lateral jsonb_array_elements(data->'restaurants') v
  join roster r on r.id=(v->>'id')::uuid left join daily_items d on d.id=r.id;
$$;

create function private.helpeat_common_build_reports(p_ids uuid[])
returns table(establishment_id uuid,vi jsonb,fr jsonb)
language sql stable set search_path='' set timezone='UTC' as $$
  select e.id,coalesce(reports.items,'[]'::jsonb),
    private.helpeat_common_french(jsonb_build_object('reportSheets',coalesce(reports.items,'[]'::jsonb)))->'reportSheets'
  from public.establishments e
  left join lateral (
    select jsonb_agg(jsonb_build_object('score'${reports}
  ) reports on true
  where e.active and (p_ids is null or e.id=any(p_ids));
$$;
revoke all on function private.helpeat_common_terms(),private.helpeat_common_french(jsonb),
  private.helpeat_common_build_menus(uuid[],boolean),private.helpeat_common_build_reports(uuid[])
  from public,anon,authenticated,service_role;
`
}

export function commonCatalogTriggers(daily, outing) {
  const body=outing.match(/create function private\.helpeat_outing_enqueue\(\)[\s\S]+?\$\$;/)?.[0]
  const image=daily.match(/    when 'image' then 'select t\.establishment_id[\s\S]+?join private\.menu_dish_ai_targets t on t\.published_id = r\.id'/)?.[0]
  const sources=outing.match(/  for source in select \* from \(values[\s\S]+?\n  \) as sources\(relation,kind\) loop/)?.[0]
  const install=outing.match(/do \$\$\ndeclare\n  source record;[\s\S]+?\n\$\$;/)?.[0]
  if(!body||!image||!sources||!install) throw Error('Catalogue trigger contract changed')
  const masked = sources.replace(/\('([^']+)','([^']+)'\)/g,(row,relation,kind)=>{
    const mask=relation==='public.reviews'?2:relation==='public.restaurant_recommendation_sheets'
      ||relation==='public.current_report_publications'?4:relation==='public.establishments'
      ||relation.startsWith('private.shared_restaurant_')?7:1
    return `('${relation}','${kind}',${mask})`
  }).replace("('private.menu_dish_ai_settings','all',1)","('private.menu_dish_ai_settings','all',1),\n    ('private.dish_images','image',8)")
    .replace('as sources(relation,kind)','as sources(relation,kind,mask)')
  const trigger = body.replaceAll('helpeat_outing_enqueue','helpeat_common_enqueue')
    .replace("    when 'all' then",image+"\n    when 'all' then")
    .replace('insert into private.helpeat_outing_changes(establishment_id)','insert into private.helpeat_common_changes as q(establishment_id,mask)')
    .replace('select distinct id from affected','select distinct id,$1 from affected')
    .replace('do update set change_id=excluded.change_id\',changed,affected);',
      `do update set change_id=excluded.change_id,mask=q.mask|excluded.mask,
      report_attempts=case when excluded.mask & 4 > 0 then 0 else q.report_attempts end,
      report_retry_at=case when excluded.mask & 4 > 0 then null else q.report_retry_at end,
      report_error=case when excluded.mask & 4 > 0 then null else q.report_error end',changed,affected) using tg_argv[1]::integer;`)
  if(!trigger.includes('mask=q.mask|excluded.mask')) throw Error('Catalogue queue contract changed')
  return trigger+'\n'+install.replace(sources,masked).replaceAll('helpeat_outing_','helpeat_common_')
    .replace('helpeat_common_enqueue(%L)','helpeat_common_enqueue(%L,%L)')
    .replace('end,source.kind);','end,source.kind,source.mask);')
    .replace("helpeat_common_enqueue(''all'')',source.relation);","helpeat_common_enqueue(''all'',%L)',source.relation,source.mask);")
    +'\nrevoke all on function private.helpeat_common_enqueue() from public,anon,authenticated,service_role;'
}
