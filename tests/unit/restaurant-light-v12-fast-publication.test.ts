// @vitest-environment node
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

it('only reads a coherent prepared publication and keeps availability checks before hydration',async()=>{
  const db = new PGlite()
  const venue='10000000-0000-4000-8000-000000000001'
  const other='10000000-0000-4000-8000-000000000002'
  const menu='20000000-0000-4000-8000-000000000001'
  const org='30000000-0000-4000-8000-000000000001'
  const fragment={id:venue,name:'Hải sản',placeId:'point',reportSheets:[]}
  const index={version:'outing-e-index-1',catalogue:{restaurants:[{id:venue,name:'Hải sản',placeId:'point'}],dishTerms:[]},
    ranking:{[venue]:{facts:{},proofs:[]}}}
  try {
    await db.exec(readFileSync('tests/fixtures/helpeat-outing-fast-sources.sql','utf8'))
    await db.exec(readFileSync('supabase/migrations/20261221090000_helpeat_outing_fast_read.sql','utf8'))
    await db.exec(`insert into public.establishments values('${venue}','${org}','point',true),('${other}','${org}','other',true);
      insert into private.helpeat_common_catalog values ('${venue}','point','{}','{}','[]',null);
      insert into private.menu_dish_ai_targets values('${venue}','establishment:${venue}','${menu}','source','${menu}','source','{}');
      insert into private.menu_dish_ai_runs values('${menu}','point','succeeded','menu-dish-ai-v14');
      insert into private.dish_menu_evidence values ('establishment:${venue}','source',1,1,'associated','{"name":"Tôm nướng"}');`)
    const read=async(locale='vi')=>(await db.query<{data:{publication:string|null;index:unknown}}>(
      'select public.helpeat_outing_fast_index($1) data',[locale])).rows[0].data
    const claim=async()=>(await db.query<{lease:string|null}>("select public.helpeat_outing_fast_claim('vi') lease")).rows[0].lease
    const publish=async(lease:string)=>(await db.query<{ok:boolean}>(
      "select public.helpeat_outing_fast_publish('vi',$1,627,'projected',$2,$3) ok",
      [lease,JSON.stringify(index),JSON.stringify([fragment])])).rows[0].ok
    const details=async(publication:string,ids=[venue])=>(await db.query<{data:{items:unknown}}>(
      "select public.helpeat_outing_fast_details('vi',$1,$2) data",[publication,ids])).rows[0].data.items
    expect((await read()).publication).toBeNull()
    const first=(await claim())!
    expect(first).toMatch(/^[0-9a-f-]{36}$/u)
    expect(await claim()).toBeNull()
    expect(await publish(first)).toBe(true)
    expect(await read()).toMatchObject({publication:first,index})
    expect((await read('fr')).publication).toBeNull()
    expect(await details(first)).toEqual([fragment])
    expect(await details(first,[venue,other])).toBeNull()
    await expect(details(first,[venue,venue])).rejects.toThrow('Invalid outing candidate IDs')

    await db.exec(`insert into private.helpeat_common_changes values('${venue}',1,8,null)`)
    expect((await read()).publication).toBe(first)
    await db.exec('update private.helpeat_common_changes set mask=4')
    expect((await read()).publication).toBeNull()
    expect(await details(first)).toBeNull()
    await db.exec('delete from private.helpeat_common_changes')
    expect((await read()).publication).toBe(first)
    await db.exec("update private.dish_menu_evidence set original='{\"name\":\"Tôm hấp\"}'")
    expect((await read()).publication).toBeNull()
    expect(await details(first)).toBeNull()
    const concurrent=(await claim())!
    const legacy=async()=>(await db.query("select * from public.helpeat_outing_d_catalog('vi','menu-v14-d-3',$1)",[concurrent])).rows
    expect(await legacy()).toHaveLength(1)
    await db.exec('insert into private.dish_names values(1,\'A different name\')')
    expect(await legacy()).toEqual([])
    expect(await publish(concurrent)).toBe(false)
    expect((await read()).publication).toBeNull()
    const second=(await claim())!
    expect(await publish(second)).toBe(true)
    expect(await details(first)).toBeNull()
    await db.exec(`update public.establishments set active=false where id='${venue}'`)
    expect((await read()).publication).toBeNull()
    expect(await details(second)).toBeNull()

    const roles=await db.query(`select
      has_function_privilege('anon','public.helpeat_outing_fast_index(text)','execute') as anon,
      has_function_privilege('authenticated','public.helpeat_outing_fast_details(text,uuid,uuid[])','execute') as authenticated,
      has_function_privilege('service_role','public.helpeat_outing_fast_claim(text)','execute') as service_role,
      has_table_privilege('service_role','private.helpeat_outing_fast_venues','select') as raw`)
    expect(roles.rows).toEqual([{anon:false,authenticated:false,service_role:true,raw:false}])
  } finally { await db.close() }
},15000)
