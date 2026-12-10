-- Preserve complete published labels from the frozen snapshot. Supply equivalent
-- V14 receipts to A and B so their real display/price adapters read one fixture.
-- The earlier timing fixture used numeric surrogate dish IDs. The actual Daily
-- consumer requires strings. Use stable UUIDs in both sides of this comparison.
drop view private.current_named_restaurant_specialties,private.published_menu_restaurant_specialties;
drop function private.menu_v14_has_published_base(text,bigint),private.menu_v14_published_offers(text);
alter table private.dish_names alter column id drop identity;
alter table private.dish_names alter column id type uuid using md5('fixture-dish:'||id::text)::uuid;
alter table private.restaurant_dishes alter column dish_id type uuid using md5('fixture-dish:'||dish_id::text)::uuid;
alter table private.restaurant_dish_profiles alter column specialty_id type uuid using md5('fixture-dish:'||specialty_id::text)::uuid;
alter table private.dish_menu_evidence alter column dish_id type uuid using md5('fixture-dish:'||dish_id::text)::uuid;
alter table private.dish_images alter column dish_id type uuid using md5('fixture-dish:'||dish_id::text)::uuid;
create view private.current_named_restaurant_specialties as
  select scope,specialty_id as dish_id from private.restaurant_dish_profiles where false;
create view private.published_menu_restaurant_specialties as
  select scope,specialty_id as dish_id from private.restaurant_dish_profiles;
create function private.menu_v14_has_published_base(text,uuid) returns boolean language sql stable as $$
  select exists(select from private.restaurant_dishes d where d.scope=$1 and d.dish_id=$2 and d.enabled)
$$;

with linked as (
  select scope,array_agg(dish_id order by dish_id) ids from private.restaurant_dishes
  where enabled group by scope
), menus as (
  select t.scope,t.published_id,r.result->'publishedMenu' as menu,l.ids
  from private.menu_dish_ai_targets t join private.menu_dish_ai_runs r on r.id=t.published_id
  left join linked l on l.scope=t.scope where r.contract='menu-dish-ai-v14'
), receipts as (
  select p.published_id,coalesce(jsonb_agg(jsonb_build_object('id',coalesce(p.ids[i],p.ids[1],(select id from private.dish_names order by id limit 1)),
    'offer',jsonb_build_object('context',case when i%6=0 then 'base' else 'general' end,
      'name',coalesce(p.menu#>>array['vi',(i-1)::text],p.menu#>>array['fr',(i-1)::text]),
      'display',jsonb_build_object('vi',p.menu#>array['vi',(i-1)::text],'fr',p.menu#>array['fr',(i-1)::text]),
      'price',jsonb_build_object('amountVnd',25000+i*1000,
        'byContext',jsonb_build_object('general',jsonb_build_object('minVnd',25000+i*1000,'maxVnd',35000+i*1000)))))
    order by i) filter(where i is not null),'[]') rows
  from menus p left join lateral generate_series(1,greatest(jsonb_array_length(p.menu->'vi'),
    jsonb_array_length(p.menu->'fr'),cardinality(p.ids))) i on true
  group by p.published_id
)
update private.menu_dish_ai_runs r set result=r.result||jsonb_build_object('comparisonOffers',p.rows)
from receipts p where p.published_id=r.id;

create function private.menu_v14_published_offers(p_scope text)
returns table(dish_id uuid,offer jsonb) language plpgsql stable set search_path='' as $$
begin
  return query select (o->>'id')::uuid,o->'offer'
  from private.menu_dish_ai_targets t join private.menu_dish_ai_runs r on r.id=t.published_id
  cross join lateral jsonb_array_elements(r.result->'comparisonOffers') o
  where t.scope=p_scope and r.contract='menu-dish-ai-v14' and r.status='succeeded';
end;
$$;

-- The production V14 title transformation uses a separate pass over offers
-- for Outing. The shared compiler replaces that pass with its common CTE.
create or replace function private.menu_v14_outing(p_scope text)
returns jsonb language sql stable set search_path='' as $$
  with offers as materialized (select * from private.menu_v14_published_offers(p_scope)), terms as (
    select offer->'display' as label from offers
    union all
    select jsonb_build_object('fr',n.name,'vi',n.name)
    from private.restaurant_dishes a join private.dish_names n on n.id=a.dish_id
    where a.scope=p_scope and a.enabled and not exists(select 1 from offers where offers.dish_id=a.dish_id)
  )
  select case when exists(select 1 from private.menu_dish_ai_targets t join private.menu_dish_ai_runs j on j.id=t.published_id
    where t.scope=p_scope and j.status='succeeded' and j.contract='menu-dish-ai-v14') then
    jsonb_build_object('menuCleanupPilot',jsonb_build_object('fr',coalesce(jsonb_agg(label->'fr' order by label->>'fr'),'[]'),
      'vi',coalesce(jsonb_agg(label->'vi' order by label->>'vi'),'[]'))) else '{}'::jsonb end from terms
$$;

-- Keep the older fixture's distinct pre-V14/missing-menu paths, and add
-- shared, nontrivial price and photo values for the Daily contract.
insert into private.dish_images(dish_id,image_url,image_source)
select id,'https://example.test/dish.jpg','ai_generated' from private.dish_names order by id limit 1;
analyze;
