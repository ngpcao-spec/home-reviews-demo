create function public.helpeat_outing_zones()
returns text[]
language sql stable security definer set search_path = ''
as $$
  select case when exists (
    select 1
    from private.helpeat_common_rollout r
    join private.helpeat_common_publication p on p.singleton = r.singleton
    where r.outing_active and p.enabled and p.reconciled_at is not null
  ) then (
    select coalesce(array_agg(distinct item.zone order by item.zone), array[]::text[])
    from private.helpeat_common_catalog c
    join public.establishments e on e.id = c.establishment_id and e.active
    cross join lateral (select c.outing_core::json -> 'zones' as zones) core
    cross join lateral json_array_elements_text(
      case when json_typeof(core.zones) = 'array' then core.zones else '[]'::json end
    ) item(zone)
    where item.zone <> ''
  ) end;
$$;

revoke all on function public.helpeat_outing_zones() from public, anon, authenticated, service_role;
grant execute on function public.helpeat_outing_zones() to service_role;
notify pgrst, 'reload schema';
