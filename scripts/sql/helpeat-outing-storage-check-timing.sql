-- Keep the existing invalidation guard and measure its SQL time in the same RPC.
create or replace function public.helpeat_outing_storage_check_timed(p_pin uuid,p_ids uuid[],p_guards jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  started_at timestamptz:=clock_timestamp();
  valid boolean;
begin
  valid:=public.helpeat_outing_national_check(p_pin,p_ids,p_guards);
  return jsonb_build_object('valid',valid,'sql_ms',greatest(0,extract(epoch from clock_timestamp()-started_at)*1000));
end;
$$;

revoke all on function public.helpeat_outing_storage_check_timed(uuid,uuid[],jsonb) from public,anon,authenticated;
grant execute on function public.helpeat_outing_storage_check_timed(uuid,uuid[],jsonb) to service_role;
notify pgrst,'reload schema';
