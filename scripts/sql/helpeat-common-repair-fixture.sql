-- An existing street-food venue has one real V14 specialty and one documented
-- fallback that has no enabled association. Exercise the live builder paths.
create table private.helpeat_repair_fixture(scope text primary key,dish_id uuid,main_dish uuid);
insert into private.helpeat_repair_fixture
select t.scope,'00000000-0000-4000-8000-000000008901',a.dish_id
from private.menu_dish_ai_targets t join private.menu_dish_ai_runs r on r.id=t.published_id
cross join lateral private.menu_v14_published_offers(t.scope) a
where r.contract='menu-dish-ai-v14' and r.result#>>'{restaurant_type,value}'='street_food'
order by t.scope,a.dish_id limit 1;

insert into private.dish_names(id,name,key,aliases)
select dish_id,'Món thử nghiệm','mon-thu-nghiem','{}' from private.helpeat_repair_fixture;
delete from private.restaurant_dish_profiles p using private.helpeat_repair_fixture f where p.scope=f.scope;
insert into private.restaurant_dish_profiles(scope,specialty_id)
select scope,main_dish from private.helpeat_repair_fixture;
delete from private.dish_images i using private.helpeat_repair_fixture f where i.dish_id=f.main_dish;
insert into private.dish_images(dish_id,image_url,image_source)
select main_dish,'https://example.test/live-specialty.jpg','ai_generated' from private.helpeat_repair_fixture;

create or replace view private.published_menu_restaurant_specialties as
select p.scope,p.specialty_id as dish_id from private.restaurant_dish_profiles p
where not exists(select from private.helpeat_repair_fixture f where f.scope=p.scope)
union all
select scope,dish_id from private.helpeat_repair_fixture;
