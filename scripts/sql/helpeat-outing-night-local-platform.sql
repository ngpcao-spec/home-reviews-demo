-- Local regression fixtures for the three hosted facilities. Do not install on Supabase.
create schema cron;
create table cron.job_run_details(runid bigint primary key,jobid bigint,start_time timestamptz,status text);
create schema net;
create table net.night_requests(id bigint generated always as identity,url text,ticket uuid);
create function net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds integer)
returns bigint language sql as $$
  insert into net.night_requests(url,ticket) values(url,(body->>'ticket')::uuid) returning id
$$;
create schema vault;
create table vault.decrypted_secrets(name text primary key,decrypted_secret text);
