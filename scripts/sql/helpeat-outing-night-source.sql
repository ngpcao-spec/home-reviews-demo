-- The source read is rendered from the already qualified national capture.
-- The common projection and its existing worker retain their own lifecycle.
create table helpeat_nightly.bindings (
  venue uuid primary key,
  scope text not null,
  menu_run text,
  menu_publication uuid,
  proof_input jsonb not null
);
create index nightly_source_scope on helpeat_nightly.bindings(scope,menu_run);
create index nightly_source_publication on helpeat_nightly.bindings(menu_publication);
create table helpeat_nightly.bound_dishes (
  venue uuid not null references helpeat_nightly.bindings on delete cascade,
  dish text not null,
  primary key(venue,dish)
);
create index nightly_source_dish on helpeat_nightly.bound_dishes(dish,venue);

create function helpeat_nightly.source_dictionary()
returns jsonb language sql stable set search_path='' as $$
  select terms::jsonb from private.helpeat_common_publication where enabled
$$;

create function helpeat_nightly.collect_source(p_limit integer,p_at timestamptz)
returns integer language plpgsql set search_path='' as $$
declare cfg helpeat_nightly.settings;
declare cursor_value uuid;
declare source_row record;
declare completed integer:=0;
begin
  if helpeat_nightly.night(p_at) is null then return 0; end if;
  select * into strict cfg from helpeat_nightly.settings;
  perform set_config('request.path','/rpc/helpeat_outing_d_catalog',true);
  if cfg.global_source_stamp is not null then
    with page as materialized (
      select establishment_id id from private.helpeat_common_catalog
      where cfg.global_cursor is null or establishment_id>cfg.global_cursor order by establishment_id limit 128
    ), marks as (
      insert into helpeat_nightly.dirty as d(venue,mask) select id,8 from page
      on conflict(venue,writer) do update set mask=d.mask|8 returning venue
    ) select (select id from page order by id desc limit 1) into cursor_value;
    update helpeat_nightly.settings set global_source_stamp=case when cursor_value is null then null else cfg.global_source_stamp end,
      global_cursor=cursor_value where global_source_stamp=cfg.global_source_stamp;
  end if;

  -- Collection takes a single statement snapshot of the material inputs and
  -- their journal stamps. Revalidation when consuming a stamp is optimistic.
  for source_row in
    with dirty_venues as materialized (
      select distinct d.venue from helpeat_nightly.dirty d
      where not exists(select from private.helpeat_common_changes q where q.establishment_id=d.venue and (q.mask&7>0 or q.report_error is not null))
      order by d.venue limit greatest(1,least(p_limit,64))
    ), picked as materialized (
      select v.venue,array_agg(d.stamp) stamps,bit_or(d.mask) mask
      from dirty_venues v join helpeat_nightly.dirty d using(venue)
      group by v.venue
    ), selected as materialized (
      select e.id,private.dish_scope(e.id) scope,e.place_id,(p.mask&8>0 or old.scope is distinct from private.dish_scope(e.id)) compile_proof
      from picked p join public.establishments e on e.id=p.venue and e.active
      join private.helpeat_common_catalog c on c.establishment_id=e.id
      left join helpeat_nightly.bindings old on old.venue=e.id
    ), proof_venues as materialized (
      select id,scope,place_id from selected where compile_proof
    ), cleanup as materialized (
      select distinct r.establishment_id venue
      from (
        select distinct b.id from private.helpeat_menu_cleanup_batches b
        join private.helpeat_menu_cleanup_lots l on l.batch_id=b.id join proof_venues v on v.id=l.establishment_id where b.active
      ) b cross join lateral private.helpeat_menu_cleanup_ready(b.id) r
      join proof_venues s on s.id=r.establishment_id where r.outing_menu<>'{}'::jsonb
    ), binding as materialized (
      select s.id,s.scope,t.published_id menu_publication,t.published_source_run menu_run
      from proof_venues s left join private.menu_dish_ai_targets t on t.establishment_id=s.id and t.scope=s.scope
        and t.published_source_run is not null and not exists(select from cleanup c where c.venue=s.id)
        and exists(select from private.menu_dish_ai_runs r where r.id=t.published_id and r.place_id=s.place_id
          and r.status='succeeded' and r.contract='menu-dish-ai-v14')
    ), objects as materialized (
      select p.* from helpeat_nightly.source_details((select coalesce(jsonb_agg(to_jsonb(b)),'[]') from binding b)) p
      union all
      select e.id,old.proof_input||jsonb_build_object(
        'organization',e.organization_id,'scope',s.scope,
        'venue',(c.outing_core::jsonb-'updated_at'-'synced_at')||c.rating||jsonb_build_object('reportSheets',c.reports_vi::jsonb),
        'reportsFr',coalesce(c.reports_fr,c.reports_vi)::jsonb
      ) from selected s join public.establishments e on e.id=s.id
      join private.helpeat_common_catalog c on c.establishment_id=e.id
      join helpeat_nightly.bindings old on old.venue=s.id where not s.compile_proof
    )
    select p.venue,p.stamps,d.body,b.scope,b.menu_run,b.menu_publication,s.compile_proof
    from picked p left join objects d on d.id=p.venue left join selected s on s.id=p.venue
    left join binding b on b.id=p.venue order by p.venue
  loop
    if not helpeat_nightly.record_source(source_row.venue,source_row.stamps,source_row.body) then continue; end if;
    if source_row.body is null then
      delete from helpeat_nightly.bindings where venue=source_row.venue;
    elsif source_row.compile_proof then
      insert into helpeat_nightly.bindings as b values(source_row.venue,source_row.scope,source_row.menu_run,source_row.menu_publication,
        jsonb_build_object('dishes',source_row.body->'dishes','evidence',source_row.body->'evidence'))
      on conflict(venue) do update set scope=excluded.scope,menu_run=excluded.menu_run,menu_publication=excluded.menu_publication,proof_input=excluded.proof_input
      where (b.scope,b.menu_run,b.menu_publication,b.proof_input) is distinct from
        (excluded.scope,excluded.menu_run,excluded.menu_publication,excluded.proof_input);
      with attached as materialized (
        select d.dish_id::text id from private.restaurant_dishes d where d.scope=source_row.scope and d.enabled
        union select r.specialty_id::text from private.restaurant_dish_profiles r where r.scope=source_row.scope and r.specialty_id is not null
        union select o->>'dishId' from jsonb_array_elements(source_row.body->'evidence') p
          cross join lateral jsonb_array_elements(p->'offers') o where o->>'dishId' is not null
      ), watched as materialized (
        select id from attached
        union select n.parent_id::text from private.dish_names n join attached a on a.id=n.id::text where n.parent_id is not null
      ), removed as (
        delete from helpeat_nightly.bound_dishes b where b.venue=source_row.venue
          and not exists(select from watched w where w.id=b.dish)
      )
      insert into helpeat_nightly.bound_dishes select source_row.venue,id from watched on conflict do nothing;
    end if;
    completed:=completed+1;
  end loop;
  return completed;
end;
$$;

create function helpeat_nightly.source_details(p_selected jsonb)
returns table(id uuid,body jsonb) language sql stable set search_path='' as $$
__SOURCE_DETAILS__
$$;

create function helpeat_nightly.catalogue_event()
returns trigger language plpgsql security definer set search_path='' as $$
declare mask integer:=0;
begin
  if tg_op='DELETE' then perform helpeat_nightly.mark(old.establishment_id,15);return null; end if;
  if tg_op='INSERT' then perform helpeat_nightly.mark(new.establishment_id,15);return null; end if;
  if old.outing_core is distinct from new.outing_core and
    (old.outing_core::jsonb-'updated_at'-'synced_at') is distinct from (new.outing_core::jsonb-'updated_at'-'synced_at') then mask:=mask|1; end if;
  if old.rating is distinct from new.rating then mask:=mask|2; end if;
  if (old.reports_vi,coalesce(old.reports_fr,old.reports_vi)) is distinct from
    (new.reports_vi,coalesce(new.reports_fr,new.reports_vi)) then mask:=mask|4; end if;
  if mask<>0 then perform helpeat_nightly.mark(new.establishment_id,mask); end if;
  return null;
end;
$$;

create function helpeat_nightly.identity_event()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' then perform helpeat_nightly.mark_with_cleanup_peers(old.id,15);
  elsif tg_op='INSERT' or (old.active,old.place_id,old.organization_id) is distinct from (new.active,new.place_id,new.organization_id) then
    perform helpeat_nightly.mark_with_cleanup_peers(new.id,15);
  end if;
  return null;
end;
$$;

create function helpeat_nightly.mark_with_cleanup_peers(p_venue uuid,p_mask int)
returns void language sql volatile set search_path='' as $$
  select helpeat_nightly.mark(id,p_mask)
  from (select p_venue id
    union select l.establishment_id from private.helpeat_menu_cleanup_lots owner
    join private.helpeat_menu_cleanup_batches b on b.id=owner.batch_id and b.active
    join private.helpeat_menu_cleanup_lots l on l.batch_id=b.id where owner.establishment_id=p_venue) venues
$$;

create function helpeat_nightly.proof_event()
returns trigger language plpgsql security definer set search_path='' as $$
declare a jsonb:=case when tg_op<>'INSERT' then to_jsonb(old) end;
declare b jsonb:=case when tg_op<>'DELETE' then to_jsonb(new) end;
declare venue_id uuid;
begin
  if (a-'updated_at'-'checked_at') is not distinct from (b-'updated_at'-'checked_at') then return null; end if;
  if tg_table_name='menu_dish_ai_targets' then
    if (a->'published_id',a->'published_source_run',a->'scope',a->'source_run',a->'run_id',a->'source_raw') is not distinct from
      (b->'published_id',b->'published_source_run',b->'scope',b->'source_run',b->'run_id',b->'source_raw') then return null; end if;
    for venue_id in select distinct id from (values((a->>'establishment_id')::uuid),((b->>'establishment_id')::uuid)) ids(id) where id is not null
    loop perform helpeat_nightly.mark_with_cleanup_peers(venue_id,8);end loop;
  elsif tg_table_name='dish_names' then
    for venue_id in select distinct venue from helpeat_nightly.bound_dishes where dish in (a->>'id',b->>'id')
    loop perform helpeat_nightly.mark(venue_id,8);end loop;
  elsif tg_table_name='menu_dish_ai_runs' then
    for venue_id in select distinct venue from helpeat_nightly.bindings where menu_publication in ((a->>'id')::uuid,(b->>'id')::uuid)
    loop perform helpeat_nightly.mark(venue_id,8);end loop;
  elsif tg_table_name='shared_restaurant_establishments' then
    for venue_id in select distinct id from (values((a->>'establishment_id')::uuid),((b->>'establishment_id')::uuid)) ids(id) where id is not null
    loop perform helpeat_nightly.mark_with_cleanup_peers(venue_id,8);end loop;
  elsif tg_table_name='shared_restaurant_subscriptions' then
    for venue_id in select distinct l.establishment_id from private.shared_restaurant_establishments l
      where (l.restaurant_id::text,l.organization_id::text) in ((a->>'restaurant_id',a->>'organization_id'),(b->>'restaurant_id',b->>'organization_id'))
    loop perform helpeat_nightly.mark_with_cleanup_peers(venue_id,8);end loop;
  elsif tg_table_name='helpeat_menu_cleanup_batches' then
    for venue_id in select distinct establishment_id from private.helpeat_menu_cleanup_lots
      where batch_id in ((a->>'id')::uuid,(b->>'id')::uuid)
    loop perform helpeat_nightly.mark(venue_id,8);end loop;
  elsif tg_table_name='helpeat_menu_cleanup_lots' then
    for venue_id in select distinct id from (
      values((a->>'establishment_id')::uuid),((b->>'establishment_id')::uuid)
      union all select establishment_id from private.helpeat_menu_cleanup_lots where batch_id in ((a->>'batch_id')::uuid,(b->>'batch_id')::uuid)
    ) ids(id) where id is not null
    loop perform helpeat_nightly.mark(venue_id,8);end loop;
  elsif tg_table_name in ('menu_dish_ai_settings','shared_restaurant_runtime') then
    update helpeat_nightly.settings set global_source_stamp=gen_random_uuid(),global_cursor=null where singleton;
  else
    -- Unpublished parser batches normally have no registered published run.
    -- A target switch will mark their venue when they become visible.
    for venue_id in select distinct venue from helpeat_nightly.bindings
      where scope in (a->>'scope',b->>'scope') and (tg_table_name in ('restaurant_dishes','restaurant_dish_profiles')
        or menu_run in (a->>'source_run',a->>'run_id',b->>'source_run',b->>'run_id'))
    loop perform helpeat_nightly.mark_with_cleanup_peers(venue_id,8);end loop;
  end if;
  return null;
end;
$$;

create function helpeat_nightly.dictionary_event()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.terms is distinct from new.terms then
    update helpeat_nightly.settings set dictionary_stamp=gen_random_uuid() where singleton;
  end if;
  return null;
end;
$$;

-- The production render leaves the triggers outside the schema installation.
-- Enable them only after seeding the reverse bindings and approving cutover.
revoke all on all functions in schema helpeat_nightly from public,anon,authenticated,service_role;
