-- Candidate entry point for a future clock switch. Applying this definition
-- does not schedule it or replace the existing national activation function.
create or replace function private.helpeat_outing_storage_activate(p_now timestamptz)
returns uuid language plpgsql set search_path='' as $$
declare
  day date:=(p_now at time zone 'Asia/Ho_Chi_Minh')::date;
  midnight timestamptz:=day::timestamp at time zone 'Asia/Ho_Chi_Minh';
  r private.helpeat_outing_national_release;
  predecessor uuid;
begin
  if p_now>=midnight+interval '1 minute' or not pg_try_advisory_xact_lock(39724702) then return null; end if;
  if exists(select from private.helpeat_outing_national_event where service_day=day) then return null; end if;
  select release into predecessor from private.helpeat_outing_national_active;
  select * into r from private.helpeat_outing_national_release
  where service_day=day and not preview and ready_at<midnight and published_at is null
    and failure is null and base is not distinct from predecessor for update skip locked;
  if not found then
    update private.helpeat_outing_national_release set failure='incomplete_at_midnight' where id in (
      select id from private.helpeat_outing_national_release where service_day=day and not preview
        and published_at is null and failure is null for update skip locked);
    insert into private.helpeat_outing_national_event values(day,p_now,predecessor,'kept_previous',
      case when exists(select from private.helpeat_outing_national_release where service_day=day and not preview)
      then 'incomplete_at_midnight' else 'no_capture' end);
    return null;
  end if;
  if not exists(select from helpeat_regional_storage.releases s
      where s.publication=r.id and s.compatibility=r.compatibility and s.ready_at<midnight)
    or (select count(*) from helpeat_regional_storage.entries where publication=r.id and language='vi')<>r.expected
    or (select count(*) from helpeat_regional_storage.entries where publication=r.id and language='fr')<>r.expected
    or not helpeat_regional_storage.objects_present(r.id) then
    update private.helpeat_outing_national_release set failure='storage_incomplete_at_midnight' where id=r.id;
    insert into private.helpeat_outing_national_event values(day,p_now,predecessor,'kept_previous','storage_incomplete_at_midnight');
    raise log 'HELPEAT_OUTING_STORAGE_PUBLICATION kept_previous service_day=%', day;
    return null;
  end if;
  return private.helpeat_outing_national_activate(p_now);
end;
$$;
revoke all on function private.helpeat_outing_storage_activate(timestamptz) from public,anon,authenticated;
