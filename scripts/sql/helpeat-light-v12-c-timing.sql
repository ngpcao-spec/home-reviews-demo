begin;
set local lock_timeout = '3s';

-- Keep the projected, overlaid and direct paths together so a measured read
-- follows exactly the same freshness and rollback rules as the existing RPC.
create function private.helpeat_common_outing_read(p_language text)
returns table(catalogue json, revision bigint, source text)
language plpgsql stable set search_path = '' as $$
declare
  publication private.helpeat_common_publication;
begin
  select * into publication from private.helpeat_common_publication;
  if p_language in ('vi','fr') and publication.enabled
    and publication.reconciled_at is not null and publication.reports_reconciled_at is not null
    and publication.terms is not null then
    if not exists(select from private.helpeat_common_changes where mask & 7 > 0) then
      return query select ('{"dishTerms":'||publication.terms||',"restaurants":['||coalesce((
        select string_agg(left(c.outing_core,-1)||',"reportSheets":'||
          case when p_language='fr' then coalesce(c.reports_fr,c.reports_vi) else c.reports_vi end||','||
          substr(c.rating::text,2),',' order by c.establishment_id)
        from private.helpeat_common_catalog c), '')||']}')::json, publication.outing_revision, 'projected'::text;
      return;
    end if;
    if not exists(select from private.helpeat_common_changes where report_error is not null) then
      begin
        return query select private.helpeat_common_pending_outing(p_language,publication.terms),null::bigint,'overlay'::text;
        return;
      exception when others then
        -- The current reader also falls back when a pending fragment cannot be built.
        null;
      end;
    end if;
  end if;
  return query select public.restaurant_light_v12_helpeat_source(p_language)::json,null::bigint,'direct'::text;
end;
$$;
revoke all on function private.helpeat_common_outing_read(text) from public,anon,authenticated,service_role;

create or replace function private.helpeat_common_outing(p_language text)
returns table(catalogue json, revision bigint, projected boolean)
language sql stable set search_path = '' as $$
  select r.catalogue,r.revision,r.source='projected' from private.helpeat_common_outing_read(p_language) r;
$$;

create function public.helpeat_outing_catalog_timed(p_language text)
returns table(catalogue json, revision bigint, source text, sql_ms double precision)
language plpgsql security definer set search_path = '' as $$
declare
  started timestamptz := clock_timestamp();
begin
  if (select outing_active from private.helpeat_common_rollout) then
    select r.catalogue,r.revision,r.source into catalogue,revision,source
    from private.helpeat_common_outing_read(p_language) r;
  else
    catalogue := public.restaurant_light_v12_helpeat_source(p_language)::json;
    revision := null;
    source := 'direct';
  end if;
  sql_ms := extract(epoch from (clock_timestamp()-started))*1000;
  return next;
end;
$$;
revoke all on function public.helpeat_outing_catalog_timed(text) from public,anon,authenticated,service_role;
grant execute on function public.helpeat_outing_catalog_timed(text) to service_role;
notify pgrst,'reload schema';

commit;
