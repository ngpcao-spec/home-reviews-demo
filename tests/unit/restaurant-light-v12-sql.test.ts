// @vitest-environment node
import { expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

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
