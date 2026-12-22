-- Keep the normal public reader active while the designated account qualifies Storage.
create table helpeat_nightly.pilot (
  singleton boolean primary key default true check(singleton),
  user_id uuid not null references auth.users(id) on delete cascade,
  enabled boolean not null default false
);
alter table helpeat_nightly.pilot enable row level security;
revoke all on table helpeat_nightly.pilot from public,anon,authenticated,service_role;

create function public.helpeat_outing_storage_access()
returns jsonb language sql stable security definer set search_path='' as $$
  with caller as (select public.helpeat_google_user() as id)
  select jsonb_build_object('userId',caller.id,'bucket',(
    select manifest.bucket
    from helpeat_nightly.pilot p
    cross join private.helpeat_outing_national_active active
    join private.helpeat_outing_national_release release on release.id=active.release
    join helpeat_regional_storage.releases manifest on manifest.publication=release.id
    join storage.buckets bucket on bucket.id=manifest.bucket
    where p.enabled and p.user_id=caller.id and release.published_at is not null
      and release.failure is null and manifest.ready and manifest.compatibility=release.compatibility and not bucket.public
  ))
  from caller where caller.id is not null;
$$;
revoke all on function public.helpeat_outing_storage_access() from public,anon;
grant execute on function public.helpeat_outing_storage_access() to authenticated;
