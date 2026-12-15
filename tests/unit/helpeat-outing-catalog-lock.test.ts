// @vitest-environment node
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

it('keeps the shared pilot lock except for the Helpeat catalogue snapshot', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema private;
      create table private.shared_restaurant_runtime(enabled boolean);
      insert into private.shared_restaurant_runtime values(true);
      create table private.shared_restaurant_pilot_places(place_id text primary key);
      insert into private.shared_restaurant_pilot_places values('ChIJ-fixture');
      create function public.shared_restaurant_runtime_enabled() returns boolean
      language sql stable security definer as $$
        select enabled from private.shared_restaurant_runtime
      $$;
      create function private.shared_pilot_place(p_place text) returns boolean
      language plpgsql volatile security definer as $$
      begin
        perform pg_advisory_xact_lock(75302145);
        return public.shared_restaurant_runtime_enabled() and exists(
          select 1 from private.shared_restaurant_pilot_places where place_id = p_place);
      end
      $$;
      create function public.helpeat_outing_d_catalog(p_language text,p_algorithm text) returns boolean
      language sql stable security definer as $$
        select private.shared_pilot_place(p_algorithm)
      $$;
      revoke all on function public.helpeat_outing_d_catalog(text,text),
        private.shared_pilot_place(text) from public, anon, authenticated;
      grant execute on function public.helpeat_outing_d_catalog(text,text),
        private.shared_pilot_place(text) to service_role;
    `)
    const catalogue = "select public.helpeat_outing_d_catalog('vi','ChIJ-fixture') as allowed"
    const observe = async (mode: string, statement = catalogue, path = '/rpc/helpeat_outing_d_catalog') => {
      await db.exec('begin ' + mode)
      try {
        await db.query("select set_config('request.path',$1,true)",[path])
        const allowed = (await db.query<{allowed:boolean}>(statement)).rows[0].allowed
        const { locked } = (await db.query<{locked:boolean}>(`
          select exists(select 1 from pg_locks where locktype='advisory' and pid=pg_backend_pid()
            and classid=0 and objid=75302145 and objsubid=1) as locked
        `)).rows[0]
        return { allowed, locked }
      } finally {
        await db.exec('rollback')
      }
    }
    const snapshot = 'isolation level repeatable read read only'
    expect(await observe(snapshot)).toEqual({allowed:true, locked:true})

    await db.exec(readFileSync('supabase/migrations/20261215084841_helpeat_outing_catalog_lock.sql','utf8'))
    expect(await observe(snapshot)).toEqual({allowed:true, locked:false})
    expect(await observe(snapshot,"select public.helpeat_outing_d_catalog('vi','ChIJ-absent') as allowed"))
      .toEqual({allowed:false, locked:false})
    expect(await observe('isolation level repeatable read read write'))
      .toEqual({allowed:true, locked:true})
    expect(await observe('isolation level read committed read only'))
      .toEqual({allowed:true, locked:true})
    expect(await observe(snapshot,"select private.shared_pilot_place('ChIJ-fixture') as allowed",
      '/rpc/shared_restaurant_for_establishment'))
      .toEqual({allowed:true, locked:true})

    const permissions = await db.query(`
      select has_function_privilege('anon','public.helpeat_outing_d_catalog(text,text)','execute') as anon,
             has_function_privilege('authenticated','public.helpeat_outing_d_catalog(text,text)','execute') as member,
             has_function_privilege('service_role','public.helpeat_outing_d_catalog(text,text)','execute') as service
    `)
    expect(permissions.rows).toEqual([{anon:false,member:false,service:true}])
    await db.exec('update private.shared_restaurant_runtime set enabled=false')
    expect(await observe(snapshot)).toEqual({allowed:false, locked:false})
  } finally {
    await db.close()
  }
},15000)
