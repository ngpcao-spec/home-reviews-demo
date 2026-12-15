// @vitest-environment node
import { expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

it('lists only active published zones and keeps the reader service-only',async()=>{
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema private;
      create table private.helpeat_common_rollout(singleton bool,outing_active bool);
      insert into private.helpeat_common_rollout values(true,true);
      create table private.helpeat_common_publication(singleton bool,enabled bool,reconciled_at timestamptz);
      insert into private.helpeat_common_publication values(true,true,now());
      create table private.helpeat_common_catalog(establishment_id int,outing_core text);
      create table public.establishments(id int primary key,active bool);
      insert into public.establishments values(1,true),(2,true),(3,false),(4,true);
      insert into private.helpeat_common_catalog values
        (1,'{"zones":["Nha Trang","Cam Lâm",null,""]}'),
        (2,'{"zones":["Nha Trang"]}'),
        (3,'{"zones":["Archived zone"]}'),
        (4,'{"zones":null}');
    `)
    await db.exec(readFileSync('supabase/migrations/20261215061216_helpeat_outing_zones.sql','utf8'))
    const read = async () => (await db.query('select public.helpeat_outing_zones() as zones')).rows[0]
    for (const role of ['anon','authenticated']) {
      await db.exec('set role '+role)
      await expect(read()).rejects.toThrow('permission denied')
      await db.exec('reset role')
    }
    await db.exec('set role service_role')
    expect(await read()).toEqual({zones:['Cam Lâm','Nha Trang']})
    await db.exec('reset role; update private.helpeat_common_rollout set outing_active=false; set role service_role')
    expect(await read()).toEqual({zones:null})
    await db.exec('reset role; update private.helpeat_common_rollout set outing_active=true; update private.helpeat_common_publication set reconciled_at=null; set role service_role')
    expect(await read()).toEqual({zones:null})
  } finally { await db.close() }
},15000)

it('returns the same catalogue in FR and VI while reporting the actual read path to the service role',async()=>{
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema private;
      create table private.helpeat_common_rollout(outing_active bool);
      insert into private.helpeat_common_rollout values(true);
      create table private.helpeat_common_publication(
        enabled bool,reconciled_at timestamptz,reports_reconciled_at timestamptz,terms text,outing_revision bigint);
      insert into private.helpeat_common_publication values(true,now(),now(),'["menu"]',6);
      create table private.helpeat_common_changes(mask int,report_error text);
      create table private.helpeat_common_catalog(establishment_id int,outing_core text,reports_fr text,reports_vi text,rating json);
      insert into private.helpeat_common_catalog values(1,'{"name":"Fixture"}','["FR"]','["VI"]','{"rating":4.5}');
      create function private.helpeat_common_pending_outing(p_language text,p_terms text)
      returns json language plpgsql stable as $$
      begin
        if exists(select from private.helpeat_common_changes where mask=3) then raise exception 'fixture failed'; end if;
        return json_build_object('overlay',p_language,'dishTerms',p_terms::json);
      end;
      $$;
      create function public.restaurant_light_v12_helpeat_source(text) returns jsonb language sql stable
      as $$ select jsonb_build_object('direct',$1) $$;
    `)
    const load = (name:string) => readFileSync('scripts/sql/'+name+'.sql','utf8')
    const common = load('helpeat-common-catalog')
    const cutover = load('helpeat-common-cutover')
    const extract = (sql:string,fn:string) => sql.match(new RegExp('create function '+fn.replace('.','\\.')+'\\([\\s\\S]*?\\n\\$\\$;'))![0]
    for (const fn of ['private.helpeat_common_pending_or_legacy','private.helpeat_common_outing']) await db.exec(extract(common,fn))
    await db.exec(extract(cutover,'public.helpeat_outing_catalog'))

    const rows = async (fn:string,locale:string) => (await db.query('select * from '+fn+'($1)',[locale])).rows[0]
    const states = [
      ['', 'projected'],
      ['insert into private.helpeat_common_changes values(1,null)', 'overlay'],
      ["update private.helpeat_common_changes set report_error='fixture'", 'direct'],
      ['update private.helpeat_common_changes set report_error=null,mask=3', 'direct'],
      ['delete from private.helpeat_common_changes; update private.helpeat_common_rollout set outing_active=false', 'direct'],
    ]
    const old = []
    for (const [statement] of states) {
      if (statement) await db.exec(statement)
      old.push(await Promise.all(['fr','vi'].map(locale=>rows('public.helpeat_outing_catalog',locale))))
    }
    await db.exec("update private.helpeat_common_rollout set outing_active=true")
    await db.exec(load('helpeat-light-v12-c-timing'))
    for (const role of ['anon','authenticated']) {
      await db.exec('set role '+role)
      await expect(rows('public.helpeat_outing_catalog_timed','vi')).rejects.toThrow('permission denied')
      await db.exec('reset role')
    }
    for (const [step,[statement,source]] of states.entries()) {
      if (statement) await db.exec(statement)
      for (const [i,locale] of ['fr','vi'].entries()) {
        const previous = old[step][i]
        expect(await rows('public.helpeat_outing_catalog',locale)).toEqual(previous)
        await db.exec('set role service_role')
        const measured = await rows('public.helpeat_outing_catalog_timed',locale)
        await db.exec('reset role')
        expect(measured).toEqual({catalogue:previous.catalogue,revision:previous.revision,source,sql_ms:expect.any(Number)})
        expect(measured.sql_ms).toBeGreaterThanOrEqual(0)
      }
    }
  } finally { await db.close() }
},30000)

it('keeps source data and cache server-only and scopes and deduplicates attempts', async()=>{
  const db=new PGlite()
  const a='aaaaaaaa-0000-4000-8000-000000000001', b='bbbbbbbb-0000-4000-8000-000000000002'
  const one='cccccccc-0000-4000-8000-000000000003', two='dddddddd-0000-4000-8000-000000000004'
  const hash='a'.repeat(64)
  const sql=readFileSync('supabase/migrations/20261130063128_restaurant_light_v12_preview.sql','utf8')
  const dated=readFileSync('supabase/migrations/20261130094537_restaurant_light_v12_test_corpus_changed.sql','utf8')
  try {
    await db.exec(`
      create role anon;create role authenticated;create role service_role;
      create schema private;create schema auth;
      create table auth.users(id uuid primary key);
      insert into auth.users values('${a}'),('${b}');
      create table public.establishments(id uuid primary key,organization_id uuid,active bool,name text,address text,
        photo_url text,google_id text,place_id text);
      create table private.google_place_profiles(establishment_id uuid,organization_id uuid,profile jsonb);
      create table private.menu_dish_ai_targets(establishment_id uuid,scope text,published_id uuid);
      create table private.menu_dish_ai_runs(id uuid,status text,place_id text,result jsonb);
      create table private.restaurant_dish_profiles(scope text,specialty_id bigint);
      create table private.restaurant_dishes(dish_id bigint,scope text,enabled bool);
      create table private.dish_names(id bigint,name text,aliases text[]);
      create function private.dish_scope(uuid) returns text language sql immutable as $$select $1::text$$;
      create table public.restaurant_recommendation_sheets(establishment_id uuid,organization_id uuid,language text,report_id uuid,
        source_run_id uuid,report_generated_at timestamptz,calculation_version text,stale bool,stale_reason text,corpus jsonb,metadata jsonb,
        report_sections jsonb,calculation jsonb,global_score numeric);
      create table public.current_report_publications(report_id uuid,source_run_id uuid,organization_id uuid,establishment_id uuid,
        language text,scope jsonb,stale bool,stale_reason text,generated_at timestamptz,document jsonb,evidence_bindings jsonb,source_bindings jsonb);
      insert into public.establishments values ('${one}','${a}',true,'Bún bò','Nha Trang',null,null,'first'),
        ('${two}','${b}',true,'Bistro','Nha Trang',null,null,'second');
      insert into private.dish_names values (1,'Bún bò',array['Bún bò Huế']);
      insert into private.restaurant_dishes values (1,'${one}',true);
      grant select on public.establishments, public.restaurant_recommendation_sheets, public.current_report_publications to service_role;
      insert into public.restaurant_recommendation_sheets
        (establishment_id,organization_id,language,report_id,source_run_id,report_generated_at,global_score,stale,stale_reason)
        values ('${one}','${a}','vi','${a}','${b}','2026-11-20',4.5,true,'CORPUS_CHANGED');
      insert into public.current_report_publications
        (establishment_id,organization_id,language,report_id,source_run_id,generated_at,stale,stale_reason)
        values ('${one}','${a}','vi','${a}','${b}','2026-11-20',true,'CORPUS_CHANGED');
    `)
    await db.exec(sql)
    await db.exec(dated)
    const call=async (text:string,args:unknown[]=[]) => (await db.query<{data:any}>(text,args)).rows[0]?.data
    for (const role of ['anon','authenticated']) {
      await db.exec('set role '+role)
      await expect(call("select public.restaurant_light_v12_source(null,'vi') data")).rejects.toThrow('permission denied')
      await expect(call("select public.restaurant_light_v12_test_source(null,'vi') data")).rejects.toThrow('permission denied')
      await expect(call('select public.restaurant_light_v12_reserve($1,$2) data',[a,hash])).rejects.toThrow('permission denied')
      await expect(db.query('select public.restaurant_light_v12_log($1,$2)',[a,{candidate_count:1}])).rejects.toThrow('permission denied')
      await db.exec('reset role')
    }
    await db.exec('set role service_role')
    await expect(db.query('select * from private.restaurant_light_v12_runs')).rejects.toThrow('permission denied')
    await expect(db.query('select * from private.restaurant_light_v12_searches')).rejects.toThrow('permission denied')
    const source=await call("select public.restaurant_light_v12_source(null,'vi') data")
    expect(source.restaurants).toHaveLength(2)
    expect(source.restaurants.find((x:{id:string})=>x.id===one).menu).toEqual([{name:'Bún bò',aliases:['Bún bò Huế']}])
    expect(source.restaurants.find((x:{id:string})=>x.id===one).sheet).toBeNull()
    const testSource=()=>call("select public.restaurant_light_v12_test_source(null,'vi') data")
    const withReports=await testSource()
    expect(withReports.restaurants.find((x:{id:string})=>x.id===one).reportSheets).toMatchObject([
      {score:4.5,sheet:{report_id:a,stale_reason:'CORPUS_CHANGED',publication:{stale_reason:'CORPUS_CHANGED'}}},
    ])
    expect(withReports.restaurants.find((x:{id:string})=>x.id===two).reportSheets).toEqual([])
    expect((await call("select public.restaurant_light_v12_source($1,'vi') data",[a])).restaurants.map((x:{id:string})=>x.id)).toEqual([one])
    const reserve=(user:string)=>call('select public.restaurant_light_v12_reserve($1,$2) data',[user,hash])
    const [owned,busy]=await Promise.all([reserve(a),reserve(a)])
    expect(owned.state).toBe('reserved')
    expect(busy.state).toBe('pending')
    expect(await call('select public.restaurant_light_v12_finish($1,$2,$3) data',[owned.id,{choices:[]},{duration_ms:10}])).toBe(true)
    expect((await reserve(a)).state).toBe('ok')
    expect((await reserve(b)).state).toBe('reserved')
    await db.query('select public.restaurant_light_v12_log($1,$2)',[a,{cache_hit:true,candidate_count:1}])
    await db.exec('reset role')
    expect((await db.query('select user_id,search from private.restaurant_light_v12_searches')).rows)
      .toEqual([{user_id:a,search:{cache_hit:true,candidate_count:1}}])
    for (const statement of [
      "update public.current_report_publications set stale_reason='MANUAL_INVALIDATION'",
      "update public.current_report_publications set stale_reason=null",
      "update public.current_report_publications set stale_reason='CORPUS_CHANGED', generated_at='2026-11-21'",
      "update public.current_report_publications set generated_at='2026-11-20', source_run_id=organization_id",
    ]) {
      await db.exec(statement)
      expect((await testSource()).restaurants.find((x:{id:string})=>x.id===one).reportSheets).toEqual([])
    }
  } finally {
    await db.close()
  }
},30000)
