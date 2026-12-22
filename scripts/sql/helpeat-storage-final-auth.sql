-- Give the 24 December trial its own expiring bearer. The 23 December
-- benchmark can revoke its temporary worker independently.
create table helpeat_storage_final.worker_auth(
  singleton boolean primary key default true check(singleton),
  fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null
);

do $$
declare secret text;
begin
  if not exists(select from private.helpeat_test_identity where project_ref='jyymmmbzfdxyhocucarv') then
    raise exception 'Helpeat-Test is required';
  end if;
  secret:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  perform vault.create_secret(secret,'helpeat_storage_final_worker','One-time isolated Storage final rehearsal');
  insert into helpeat_storage_final.worker_auth(fingerprint,expires_at)
  values(encode(sha256(convert_to(secret,'UTF8')),'hex'),timestamptz '2026-12-24 14:37:22+00');
end;
$$;

create function public.helpeat_storage_final_auth(p_fingerprint text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (select from helpeat_storage_final.worker_auth
    where fingerprint=p_fingerprint and expires_at>statement_timestamp());
$$;
revoke all on function public.helpeat_storage_final_auth(text) from public,anon,authenticated;
grant execute on function public.helpeat_storage_final_auth(text) to service_role;
