// @vitest-environment node
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

it('isolates the D publication, reuses it across report updates, and invalidates changed menu evidence',async()=>{
  const db=new PGlite()
  const venue='10000000-0000-4000-8000-000000000001'
  const publication='20000000-0000-4000-8000-000000000001'
  const dish='30000000-0000-4000-8000-000000000001'
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema private;
      create table public.establishments(id uuid primary key,place_id text,active boolean);
      insert into public.establishments values('${venue}','place',true);
      create table private.menu_dish_ai_targets(establishment_id uuid,scope text,published_id uuid,published_source_run text);
      insert into private.menu_dish_ai_targets values('${venue}','scope','${publication}','current');
      create table private.menu_dish_ai_runs(id uuid,place_id text,status text,contract text);
      insert into private.menu_dish_ai_runs values('${publication}','place','succeeded','menu-dish-ai-v14');
      create table private.restaurant_dishes(scope text,dish_id uuid);
      insert into private.restaurant_dishes values('scope','${dish}');
      create table private.menu_v14_variant_reviews(scope text,source_run text,source_row integer,classification_id uuid,dish_id uuid);
      create table private.dish_menu_evidence(scope text,run_id text,dish_id uuid,source_row integer,decision text,original jsonb);
      insert into private.dish_menu_evidence values
        ('scope','current','${dish}',1,'associated','{"name":"Grilled Prawns"}'),
        ('scope','older','${dish}',1,'associated','{"name":"Old proof"}'),
        ('scope','current','${dish}',2,'associated','{"name":"Unlinked row"}');
      create table private.helpeat_menu_cleanup_batches(id integer,active boolean);
      create function private.helpeat_menu_cleanup_ready(integer) returns table(establishment_id uuid,outing_menu jsonb)
        language sql stable as $$ select '${venue}'::uuid,'{"vi":["A separate menu"]}'::jsonb $$;
      create function private.dish_scope(uuid) returns text language sql stable as $$ select 'scope'::text $$;
      create function private.menu_v14_published_offers(text) returns table(dish_id uuid,offer jsonb)
        language sql stable as $$ select '${dish}'::uuid,'{"display":{"vi":"Prawns"},"rows":[1]}'::jsonb $$;
      create table private.fixture_rating(score numeric);
      insert into private.fixture_rating values(4.2);
      create function public.helpeat_outing_catalog_timed(text)
      returns table(catalogue json,revision bigint,source text,sql_ms double precision) language sql stable as $$
        select json_build_object('restaurants',json_build_array(json_build_object('id','${venue}',
          'name','Test','homeScore',score,'menu',json_build_array('Prawns'),
          'menuCleanupPilot',case when $1='vi' then json_build_object('vi',array['Prawns']) end,
          'reportSheets',json_build_array(json_build_object('comment',repeat('observations ',1000))))),
          'dishTerms','[]'::json),6::bigint,'projected'::text,1::double precision from private.fixture_rating $$;
    `)
    await db.exec(readFileSync('supabase/migrations/20261211054219_helpeat_outing_d_catalog.sql','utf8'))
    const permissions=await db.query(`select
      has_function_privilege('anon','public.helpeat_outing_d_catalog(text,text)','execute') as anon,
      has_function_privilege('authenticated','public.helpeat_outing_d_publish(text,text,timestamptz,jsonb)','execute') as member,
      has_function_privilege('service_role','public.helpeat_outing_d_catalog(text,text)','execute') as service,
      has_table_privilege('service_role','private.helpeat_outing_d_publication','select') as direct`)
    expect(permissions.rows).toEqual([{anon:false,member:false,service:true,direct:false}])
    const read=async(locale='vi')=>(await db.query<{basis:string;observed_at:Date;culinary:unknown;evidence:unknown;catalogue:unknown}>(
      "select * from public.helpeat_outing_d_catalog($1,'menu-v14-d-3')",[locale])).rows[0]
    const cold=await read()
    expect(cold.evidence).toEqual([{establishmentId:venue,publicationId:publication,offers:[{
      dishId:dish,display:{vi:'Prawns'},variantOf:null,originals:[{row:1,name:'Grilled Prawns',category:null}],
    }]}])
    await db.query("select public.helpeat_outing_d_publish('vi',$1,$2,$3::jsonb)",[
      cold.basis,cold.observed_at,JSON.stringify({[venue]:{test:'compiled'}}),
    ])
    const oldFrench=await read('fr')
    await db.exec(readFileSync('supabase/migrations/20261215070601_helpeat_outing_catalog_read.sql','utf8'))
    expect(await read('fr')).toMatchObject({basis:oldFrench.basis,catalogue:oldFrench.catalogue,evidence:oldFrench.evidence})
    expect(await read()).toMatchObject({basis:cold.basis,catalogue:cold.catalogue,evidence:null,
      culinary:{[venue]:{test:'compiled'}}})
    await db.exec('update private.fixture_rating set score=4.8')
    const warm=await read()
    expect(warm.basis).toBe(cold.basis)
    expect(warm).toMatchObject({catalogue:{restaurants:[{id:venue,homeScore:4.8}]},evidence:null,
      culinary:{[venue]:{test:'compiled'}}})
    await db.exec(`update private.dish_menu_evidence set original='{"name":"Steamed Prawns"}' where run_id='current' and source_row=1`)
    const updated=await read()
    expect(updated.basis).not.toBe(warm.basis)
    expect(updated).toMatchObject({culinary:null,evidence:[{offers:[{originals:[{name:'Steamed Prawns'}]}]}]})
    await db.exec('insert into private.helpeat_menu_cleanup_batches values(1,true)')
    expect((await read()).evidence).toEqual([])
  } finally { await db.close() }
},15000)
