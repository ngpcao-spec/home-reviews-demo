-- Only the catalogue RPC may read the committed pilot configuration without
-- taking the lock used for admission and configuration changes.
alter function public.helpeat_outing_d_catalog(text,text)
  set default_transaction_isolation to 'repeatable read';

create or replace function private.shared_pilot_place(p_place text)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if current_setting('request.path', true) is distinct from '/rpc/helpeat_outing_d_catalog'
    or current_setting('transaction_read_only') <> 'on'
    or current_setting('transaction_isolation') not in ('repeatable read','serializable') then
    perform pg_advisory_xact_lock(75302145);
  end if;

  return public.shared_restaurant_runtime_enabled() and exists(
    select 1 from private.shared_restaurant_pilot_places where place_id = p_place);
end;
$$;

notify pgrst, 'reload schema';
