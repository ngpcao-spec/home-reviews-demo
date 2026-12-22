-- Read-only evidence for the independent midnight rehearsal on Helpeat-Test.
with rehearsal as (select * from helpeat_storage_final.rehearsal),
publication as (
  select n.id,n.service_day,n.ready_at,n.published_at,n.failure,e.status,e.reason,
    round(extract(epoch from n.published_at-r.midnight)*1000,3) delay_ms,
    (select count(*) from helpeat_regional_storage.entries where publication=n.id and language='fr') french_rows,
    (select count(*) from helpeat_regional_storage.entries where publication=n.id and language='vi') vietnamese_rows
  from rehearsal r join helpeat_qualification_abcd.helpeat_outing_national_release n on n.id=r.release
  left join helpeat_qualification_abcd.helpeat_outing_national_event e on e.service_day=r.service_day
), checks as (
  select p.name,p.queued_at,p.completed_at,p.status,p.snapshot,p.simulated,cardinality(p.returned) restaurants,p.error,
    case when p.name='continuation_vi' then not (p.returned&&prior.returned) and not (p.place_ids&&prior.place_ids) end exclusions_preserved
  from helpeat_storage_final.probes p left join helpeat_storage_final.probes prior on prior.name='before_vi'
), cron_runs as (
  select jobid,status,start_time,end_time
  from cron.job_run_details d cross join rehearsal r
  where d.jobid between 5 and 11 and d.start_time>=r.cutoff and d.start_time<r.midnight+interval '15 minutes'
)
select jsonb_build_object('observed_at',statement_timestamp(),'project_ref',(select project_ref from private.helpeat_test_identity),
  'rehearsal',(select to_jsonb(r) from rehearsal r),'publication',(select to_jsonb(p) from publication p),
  'preparation',(select coalesce(jsonb_agg(to_jsonb(s) order by step),'[]') from helpeat_storage_final.preparation s),
  'catalogue_after',(select coalesce(jsonb_agg(to_jsonb(s) order by checked_at),'[]') from helpeat_storage_final.readback s),
  'search_probes',(select coalesce(jsonb_agg(to_jsonb(s) order by queued_at,name),'[]') from checks s),
  'cron_results',(select coalesce(jsonb_agg(to_jsonb(s) order by start_time),'[]') from cron_runs s),
  'remaining_rehearsal_jobs',(select count(*) from cron.job where jobname like 'helpeat-storage-final-%'),
  'original_night',(select jsonb_agg(jsonb_build_object('day',service_day,'status',status,'reason',reason,'at',attempted_at))
    from private.helpeat_outing_national_event where service_day='2026-12-23')) evidence;
