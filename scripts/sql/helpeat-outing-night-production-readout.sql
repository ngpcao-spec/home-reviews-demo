-- Read only. The nightly worker is the only process that prepares the catalogue.
with current_release as materialized (
  select r.* from private.helpeat_outing_national_active a
  join private.helpeat_outing_national_release r on r.id=a.release
), members as materialized (
  select v.venue,v.parts,v.location from current_release r
  join private.helpeat_outing_national_member m on m.first_generation<=r.generation
    and (m.last_generation is null or m.last_generation>r.generation)
  join private.helpeat_outing_national_version v on v.id=m.version
), entries as materialized (
  select e.* from current_release r join helpeat_regional_storage.entries e on e.publication=r.id
), needed as (
  select distinct x.sha from entries cross join lateral unnest(array[index_sha,discovery_sha,detail_sha]) x(sha)
), membership_gaps as (
  select venue,language from members cross join (values('fr'),('vi')) l(language)
  except select venue,language from entries
), extra_entries as (
  select venue,language from entries
  except select venue,language from members cross join (values('fr'),('vi')) l(language)
), job_runs as (
  select j.status,count(*) runs,round(max(extract(epoch from j.end_time-j.start_time))::numeric,3) max_seconds
  from cron.job_run_details j join cron.job c using(jobid)
  where c.jobname='helpeat-outing-night-storage-v1' and j.start_time>statement_timestamp()-interval '12 hours'
  group by j.status
)
select clock_timestamp() as checked_at,
  (select jsonb_build_object('release',r.id,'day',r.service_day,'cutoff',r.cutoff,'published_at',r.published_at,
    'expected',r.expected,'captured',r.captured,'compatible',m.compatibility=r.compatibility,
    'bucket',m.bucket,'ready',m.ready,'storage_present',helpeat_regional_storage.objects_present(r.id),
    'window_valid',helpeat_nightly.night(r.published_at) is not null,
    'publications_this_cycle',(select count(*) from private.helpeat_outing_national_event e
      where e.service_day=r.service_day and e.status='published'))
    from current_release r join helpeat_regional_storage.releases m on m.publication=r.id) release,
  (select jsonb_build_object('members',count(*),'with_gps',count(*) filter(where location is not null),
    'with_components',count(*) filter(where parts ?& array['core','menu','images','rating','reportsVi','reportsFr','proof','indexVi','indexFr']))
    from members) components,
  (select jsonb_build_object('fr',count(*) filter(where language='fr'),'vi',count(*) filter(where language='vi'),
    'missing',(select count(*) from membership_gaps),'other',(select count(*) from extra_entries)) from entries) bilingual,
  (select jsonb_build_object('objects',count(*),'gzip_bytes',coalesce(sum(a.gzip_bytes),0),
    'uncompressed_bytes',coalesce(sum(a.json_bytes),0)) from needed n join helpeat_regional_storage.assets a using(sha)) fragments,
  (select jsonb_build_object('enabled',enabled,'draft',draft,'requests',requests,'batch',batch_size,
    'paused_until',paused_until,'initial_capture_pending',global_source_stamp is not null,
    'dictionary_pending',dictionary_stamp is not null) from helpeat_nightly.settings) coordinator,
  (select count(*) from public.establishments where active) currently_active_sources,
  (select count(*) from helpeat_nightly.dirty) dirty_events,
  (select count(*) from helpeat_nightly.pending) pending_inputs,
  (select count(*) from helpeat_nightly.pilot where enabled) enabled_pilot_accounts,
  (select coalesce(jsonb_agg(to_jsonb(j) order by status),'[]'::jsonb) from job_runs j) cron_runs;
