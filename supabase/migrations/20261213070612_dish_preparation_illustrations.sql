begin;

create table private.dish_illustration_references (
  scope text not null,
  dish_id uuid not null references private.dish_names(id) on delete cascade,
  reference_id uuid references private.dish_names(id) on delete cascade,
  image_dish_id uuid references private.dish_names(id) on delete cascade,
  origin text not null check (origin in ('manual', 'reviewed')),
  evidence jsonb not null default '{}'::jsonb,
  primary key (scope, dish_id),
  check (reference_id is distinct from dish_id or image_dish_id is not null),
  check (image_dish_id is null or (origin = 'reviewed' and reference_id is not null
    and image_dish_id <> reference_id and image_dish_id <> dish_id)),
  check (reference_id is not null or origin = 'manual')
);

create index dish_illustration_references_dish_idx on private.dish_illustration_references(dish_id);
create index dish_illustration_references_reference_idx on private.dish_illustration_references(reference_id);
create index dish_illustration_references_image_idx on private.dish_illustration_references(image_dish_id)
  where image_dish_id is not null;
alter table private.dish_illustration_references enable row level security;
revoke all on private.dish_illustration_references from public, anon, authenticated, service_role;

-- Keep the existing editor permissions and the legacy dish/offer operations.
alter function public.read_restaurant_dishes(uuid) set schema private;
alter function private.read_restaurant_dishes(uuid) rename to dish_profile_before_illustrations;
alter function public.edit_restaurant_dishes(uuid, integer, text, uuid, text, uuid) set schema private;
alter function private.edit_restaurant_dishes(uuid, integer, text, uuid, text, uuid)
  rename to edit_dish_profile_before_illustrations;
revoke all on function private.dish_profile_before_illustrations(uuid),
  private.edit_dish_profile_before_illustrations(uuid, integer, text, uuid, text, uuid)
  from public, anon, authenticated, service_role;

create function public.read_restaurant_dishes(p_establishment uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  dish_profile jsonb := private.dish_profile_before_illustrations(p_establishment);
  dish_scope text := private.dish_scope(p_establishment);
  associations jsonb;
begin
  select coalesce(jsonb_agg(a.value || case
    when ref.reference_id is not null then jsonb_build_object('illustration', jsonb_build_object(
      'status', 'shared', 'referenceId', ref.reference_id, 'referenceName', target.name))
    when ref.origin = 'manual' then jsonb_build_object('illustration', jsonb_build_object('status', 'independent'))
    when a.value->>'parentId' is not null or exists (
      select 1 from jsonb_array_elements(coalesce(nullif(dish_profile->'menuOffers', 'null'::jsonb), '[]'::jsonb)) offer
      where offer->>'dishId' = a.value->>'id' and jsonb_typeof(offer->'variantOf') = 'object'
    ) then jsonb_build_object('illustration', jsonb_build_object('status', 'review'))
    else '{}'::jsonb end order by a.position), '[]'::jsonb) into associations
  from jsonb_array_elements(coalesce(dish_profile->'associations', '[]'::jsonb)) with ordinality a(value, position)
  left join private.dish_illustration_references ref
    on ref.scope = dish_scope and ref.dish_id = (a.value->>'id')::uuid
  left join private.dish_names target on target.id = ref.reference_id;
  return jsonb_set(dish_profile, '{associations}', associations);
end;
$$;

create function public.edit_restaurant_dishes(
  p_establishment uuid, p_revision integer, p_action text,
  p_dish uuid default null, p_name text default null, p_parent uuid default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  dish_scope text;
  previous jsonb;
  updated jsonb;
begin
  if p_action is distinct from 'image_reference' then
    return private.edit_dish_profile_before_illustrations(p_establishment, p_revision, p_action, p_dish, p_name, p_parent);
  end if;

  dish_scope := private.dish_access(p_establishment, true);
  perform pg_catalog.pg_advisory_xact_lock(73116901);
  previous := public.read_restaurant_dishes(p_establishment);
  if p_revision is distinct from (previous->>'revision')::integer then raise exception 'DISH_CONFLICT'; end if;
  if not exists (select 1 from private.restaurant_dishes d
      where d.scope = dish_scope and d.dish_id = p_dish and d.enabled) then
    raise exception 'DISH_NOT_FOUND';
  end if;
  if p_name is not null or p_parent = p_dish or (p_parent is not null
      and not exists (select 1 from private.dish_names n where n.id = p_parent)) then
    raise exception 'DISH_INVALID_IMAGE_REFERENCE';
  end if;

  insert into private.dish_illustration_references(scope, dish_id, reference_id, origin)
  values (dish_scope, p_dish, p_parent, 'manual')
  on conflict (scope, dish_id) do update
    set reference_id = excluded.reference_id, image_dish_id = null,
      origin = excluded.origin, evidence = excluded.evidence;

  insert into private.restaurant_dish_profiles(scope, revision) values (dish_scope, 1)
  on conflict (scope) do update
    set revision = private.restaurant_dish_profiles.revision + 1, updated_at = now();
  updated := public.read_restaurant_dishes(p_establishment);
  insert into private.dish_edit_history(scope, actor, action, before_state, after_state)
  values (dish_scope, auth.uid(), p_action, previous, updated);
  return updated;
end;
$$;

revoke all on function public.read_restaurant_dishes(uuid),
  public.edit_restaurant_dishes(uuid, integer, text, uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_restaurant_dishes(uuid),
  public.edit_restaurant_dishes(uuid, integer, text, uuid, text, uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
