alter table public.rainminer_menu_jobs add column suppress_automatic_classification boolean not null default false;

CREATE OR REPLACE FUNCTION private.capture_menu_dishes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target uuid;
begin
 if new.suppress_automatic_classification then return new; end if;
 for target in select establishment_id from (
  select new.establishment_id establishment_id
  union select establishment_id from private.rainminer_menu_requests where job_id=new.id
 ) t where establishment_id is not null order by establishment_id loop
  begin
   perform private.refresh_restaurant_dishes(target);
  exception when others then
   if new.status<>'failed' then raise; end if;
   raise warning 'MENU_AI_MISSING_MENU_ADMISSION_FAILED (%)',sqlstate;
  end;
 end loop;
 return new;
end$function$
;
