// @vitest-environment node
import { afterAll, beforeAll, beforeEach, afterEach, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import type { PGlite } from '@electric-sql/pglite'
import Ajv from 'ajv'
import { dishDatabase, ORG, ORG2, USER, USER2, savedMenu } from '../fixtures/dish-associations-database'
import { configureMenus } from '../fixtures/rainminer-menu-database'
import { advanceMenuDishAi, classifyMenuWithAi, CONTRACT, menuAiRequest, validateMenuClassification, type MenuClassification, type MenuItem, type MenuPacket } from '../../supabase/functions/_shared/menu-dish-ai'
import type { DishProfile, DishMatch } from '../../src/lib/restaurant-dishes'
import bun from '../fixtures/bun-bo-huong-giang-menu-saved.json'

let db:PGlite
beforeAll(async()=>{
 db=await dishDatabase()
 // PGlite lacks pg_cron and pg_net. The production worker entry point uses
 // the existing scheduler token; exercise its actual claim and finish SQL.
 const migration=readFileSync('supabase/migrations/20261125141350_classify_saved_menus_with_ai.sql','utf8')
 await db.exec(migration.replace(/select cron\.schedule\([\s\S]*?\$cron\$\);/,''))
 await db.exec(readFileSync('supabase/migrations/20261126023212_route_menu_dish_ai_v7.sql','utf8'))
 await db.exec(readFileSync('supabase/migrations/20261126151340_route_menu_dish_ai_v8.sql','utf8'))
 await db.exec(readFileSync('supabase/migrations/20261127070943_route_menu_dish_ai_v9.sql','utf8'))
 await db.exec(readFileSync('supabase/migrations/20261127094323_route_menu_dish_ai_v10.sql','utf8'))
 for (const [file,table] of [
  ['20261028151639_google_place_price_jobs.sql','google_place_price_jobs'],
  ['20261028164404_google_place_practical_metadata.sql','google_place_profiles'],
 ]) {
  const sql=readFileSync('supabase/migrations/'+file,'utf8')
  const createAt=sql.indexOf('create table private.'+table+'(')
  await db.exec(sql.slice(createAt,sql.indexOf('\n);',createAt)+3))
 }
 await db.exec(readFileSync('supabase/migrations/20261128082837_name_based_restaurant_specialty.sql','utf8'))
 await db.exec(readFileSync('supabase/migrations/20261128082838_ai_specialty_choice.sql','utf8'))
 // Cross-repository dependencies are covered by Helpeat's catalogue tests.
 // Stub only the two boundary functions needed to exercise the real HOME queue.
 await db.exec(`
   create table auth.users(id uuid primary key);
   insert into auth.users values ('${USER}'),('${USER2}');
   create table private.home_reviews_platform_admins(user_id uuid primary key);
   create function private.home_reviews_is_platform_admin() returns boolean
     language sql stable set search_path='' as $$
     select exists(select 1 from private.home_reviews_platform_admins where user_id=auth.uid())
   $$;
   create function private.helpeat_read_catalog() returns jsonb
     language sql stable as $$ select '{"restaurants":[]}'::jsonb $$;
 `)
 await db.exec(readFileSync('supabase/migrations/20261130004607_home_reviews_admin_dashboard.sql','utf8'))
},30000)
afterAll(async()=>{await db?.close()})
beforeEach(async()=>{await db.exec("begin;update private.menu_dish_ai_settings set enabled=true,enabled_since='1970-01-01'")})
afterEach(async()=>{await db.exec('rollback')})

const item=(kind:MenuItem['kind'],row:number,name:string|null=null):MenuItem=>({kind,row,name})
const unknownProfile:MenuClassification['menu_profile']={value:'unknown',rows:[],sections:[]}
const unknownType:MenuClassification['restaurant_type']={value:'unknown',name_evidence:null,rows:[]}
const bunResult:MenuClassification={
 items:[item('drink',4),item('drink',5),item('drink',6),item('drink',7)],
 specialty:{name:'Bún bò',rows:[1,2]},
 menu_profile:{value:'specialized',rows:[1,2],sections:[]},
 restaurant_type:unknownType,
}
const banhResult:MenuClassification={
 items:[item('drink',2),item('drink',3),item('drink',4),item('drink',16),item('non_food',15)],
 specialty:{name:'Bánh căn',rows:[1,5,6]},
 menu_profile:{value:'specialized',rows:[1,5,6],sections:[]},
 restaurant_type:unknownType,
}
const asUser=async(user=USER)=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[user])
const read=async(id:string)=>(await db.query<{v:DishProfile}>('select public.read_restaurant_dishes($1) v',[id])).rows[0].v
const search=async(query:string)=>(await db.query<{v:DishMatch[]}>('select public.search_restaurants_by_dish($1) v',[query])).rows[0].v
const add=async(name:string,place:string,org=ORG)=>{
 const id=crypto.randomUUID()
 await db.query('insert into public.establishments(id,name,organization_id,place_id) values($1,$2,$3,$4)',[id,name,org,place])
 return id
}
const save=async(id:string,place:string,run:string,raw:unknown[],drinks:number[])=>db.query(
 "insert into public.rainminer_menu_jobs(establishment_id,place_id,request_id,run_id,status,raw,result,retrieved_at) values($1,$2,$3,$4,'completed',$5,$6,clock_timestamp())",
 [id,place,crypto.randomUUID(),run,raw,{placeId:place,references:[],excludedDrinks:drinks.map(sourceRow=>({sourceRow}))}],
)
const workerRpc=async(name:string,args:Record<string,unknown>)=>{
 const keys=Object.keys(args)
 try {
  if (!['claim_menu_dish_ai','finish_menu_dish_ai'].includes(name)) throw Error('UNEXPECTED_RPC')
  const fn='public.'+name+'('+keys.map((k,i)=>k+'=> $'+(i+1)).join(',')+')'
  const response=await db.query<{v:unknown}>(name==='claim_menu_dish_ai'?'select * from '+fn:'select '+fn+' v',Object.values(args))
  return {data:name==='claim_menu_dish_ai'?response.rows:response.rows[0].v,error:null}
 } catch(error) { return {data:null,error} }
}

it('admin operations report menu availability and respect the existing classification circuit', async()=>{
 const est=await add('Bánh cuốn de test','ChIJAdminFiltered')
 await add('Sans carte','ChIJAdminMissing')
 await db.query("update private.menu_dish_ai_settings set enabled=false")
 await save(est,'ChIJAdminFiltered','admin-current-menu',[{placeId:'ChIJAdminFiltered',name:'Bánh cuốn',category:'Plat'}],[])
 await db.query("select set_config('request.jwt.claim.sub',$1,true)",[USER])
 await db.exec('savepoint no_admin')
 await expect(db.query("select public.home_reviews_admin_snapshot('overview')")).rejects.toThrow('ADMIN_REQUIRED')
 await db.exec('rollback to savepoint no_admin')
 await db.query('insert into private.home_reviews_platform_admins values($1)',[USER])
 const snapshot=async(view:string,search='',missing=false)=>(await db.query<{v:Record<string,unknown>}>(
   'select public.home_reviews_admin_snapshot($1,$2,0,$3) v',[view,search,missing])).rows[0].v
 expect(await snapshot('overview')).toMatchObject({active:2,missing:1,rainminerUsd:null})
 expect(await snapshot('restaurants','banh cuon')).toMatchObject({total:1,rows:[{name:'Bánh cuốn de test',menu_lines:1,has_details:true}]})
 expect(await snapshot('restaurants','',true)).toMatchObject({total:1,rows:[{name:'Sans carte',menu_lines:null}]})
 const prepare=async(run:string)=>(await db.query<{v:string}>(
   "select public.home_reviews_admin_menu_action($1,'prepare_classification',$2) v",[est,run])).rows[0].v
 expect(await prepare('different-archived-menu')).toBe('stale_menu')
 expect(await prepare('admin-current-menu')).toBe('classification_disabled')
 await db.query("update private.menu_dish_ai_settings set enabled=true,enabled_since=clock_timestamp()+interval '1 day'")
 await db.query('select private.refresh_restaurant_dishes($1)',[est])
 expect((await db.query('select id from private.menu_dish_ai_runs')).rows).toHaveLength(0)
 expect(await prepare('admin-current-menu')).toBe('queued')
 expect(await prepare('admin-current-menu')).toBe('queued')
 expect((await db.query('select id from private.menu_dish_ai_runs')).rows).toHaveLength(1)
 expect((await db.query('select id from public.rainminer_menu_jobs')).rows).toHaveLength(1)
 expect(await snapshot('jobs')).toMatchObject({total:6,rows:expect.arrayContaining([expect.objectContaining({kind:'action',status:'stale_menu'})])})
})

it('authorizes one paid collection with explicit confirmation and keeps equivalent requests idempotent', async()=>{
 const venue=await add('Menu demandé','ChIJAdminCollect',ORG2)
 await add('Hors de la demande','ChIJAdminUnrelated',ORG2)
 await asUser()
 const request=crypto.randomUUID()
 const collect=async(confirmed:boolean)=>(await db.query<{v:string}>(
   "select public.home_reviews_admin_menu_action($1,'collect_menu',$2,$3) v",[venue,request,confirmed])).rows[0].v
 await db.exec('savepoint ordinary')
 await expect(collect(true)).rejects.toThrow('ADMIN_REQUIRED')
 await db.exec('rollback to savepoint ordinary')
 await db.query('insert into private.home_reviews_platform_admins values($1)',[USER])
 expect(await collect(true)).toBe('MENU_LAUNCHES_DISABLED')
 await db.exec('savepoint not_confirmed')
 await expect(collect(false)).rejects.toThrow('MENU_PAID_CONFIRMATION_REQUIRED')
 await db.exec('rollback to savepoint not_confirmed')
 await configureMenus(db)
 expect(await collect(true)).toBe('collection_requested')
 await db.query('update private.rainminer_menu_config set launches_enabled=false')
 expect(await collect(true)).toBe('collection_requested')
 expect((await db.query('select establishment_id,trigger_kind,status,run_id from public.rainminer_menu_jobs')).rows)
  .toEqual([{establishment_id:venue,trigger_kind:'manual',status:'queued',run_id:null}])
 expect((await db.query('select id from private.menu_dish_ai_runs')).rows).toEqual([])
})

it('admin cancellation touches only the exact unclaimed, unshared collection', async()=>{
 const place='ChIJAdminExclusive'
 const est=await add('Menu à annuler',place), other=await add('Autre fiche',place,ORG2)
 const runningVenue=await add('Collecte en cours','ChIJAdminRunning')
 const job=async(status:string,venue=est,jobPlace=place)=>(await db.query<{id:string}>(`
   insert into public.rainminer_menu_jobs(establishment_id,place_id,request_id,status)
   values($1,$2,gen_random_uuid(),$3) returning id`,[venue,jobPlace,status])).rows[0].id
 const queued=await job('queued'), started=await job('running',runningVenue,'ChIJAdminRunning')
 await db.query("select set_config('request.jwt.claim.sub',$1,true)",[USER])
 await db.query('insert into private.home_reviews_platform_admins values($1)',[USER])
 const cancel=async(id:string,venue=est)=>(await db.query<{v:string}>(
   "select public.home_reviews_admin_menu_action($1,'cancel_collection',$2) v",[venue,id])).rows[0].v
 expect(await cancel(queued,other)).toBe('unchanged')
 expect(await cancel(started,runningVenue)).toBe('unchanged')
 await db.query('insert into private.rainminer_menu_requests(establishment_id,request_id,place_id,job_id) values($1,gen_random_uuid(),$2,$3)',[other,place,queued])
 expect(await cancel(queued)).toBe('unchanged')
 await db.query('delete from private.rainminer_menu_requests where job_id=$1',[queued])
 expect(await cancel(queued)).toBe('cancelled')
 expect(await cancel(queued)).toBe('unchanged')
 expect((await db.query('select id,status,error_code from public.rainminer_menu_jobs')).rows).toEqual(expect.arrayContaining([
   {id:queued,status:'failed',error_code:'MENU_CANCELLED_BY_ADMIN'}, {id:started,status:'running',error_code:null},
 ]))
})
const fakeAi=(result:unknown)=>{
 const call=vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{
  expect(String(url)).toBe('https://api.openai.com/v1/responses')
  expect(init?.method).toBe('POST')
  return Response.json({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(result)}]}],
   usage:{input_tokens:1000,output_tokens:450}})
 })
 return {call,run:()=>advanceMenuDishAi(workerRpc,'simulated-credential',call)}
}

const independentType={value:'street_food',name_evidence:null,rows:[]}
const nameProposal=(name='Cơm tấm',menu_context='absent')=>({
 basis:'restaurant_name',name,rows:[],name_evidence:name,menu_context,
})
const nameReply=(specialty:unknown)=>({specialty,menu_profile:unknownProfile,restaurant_type:independentType,items:[]})

async function savePlaceCategory(id:string,place:string,label:string,profilePlace=place) {
 const identity='cid-'+id
 await db.query('update public.establishments set google_id=$2,initialized_at=now() where id=$1',[id,identity])
 const receipt=await db.query<{id:string}>(`insert into private.google_place_price_jobs(
  establishment_id,organization_id,google_id,place_id,google_maps_url,language,run_id)
  select id,organization_id,google_id,place_id,'https://www.google.com/maps','vi','profile-'||id
  from public.establishments where id=$1 returning id`,[id])
 await db.query(`insert into private.google_place_profiles(establishment_id,organization_id,job_id,observed_at,profile)
  select id,organization_id,$2,now(),$3 from public.establishments where id=$1`,[id,receipt.rows[0].id,
   {identity:{place_id:profilePlace,cid:identity},categories:{raw:[label]},binding:{run_id:'profile-'+id}}])
}

it('publishes an absent-menu name proposal after independent saved street-food evidence, without exporting a dish',async()=>{
 const place='ChIJNameOnly'
 const id=await add('Cơm Tấm An Nhiên',place)
 await db.query('select private.refresh_restaurant_dishes($1)',[id])
 expect(await fakeAi(nameReply(nameProposal())).run()).toEqual({claimed:0})
 await savePlaceCategory(id,place,'Street food restaurant')
 const ai=fakeAi(nameReply(nameProposal()))
 expect(await ai.run()).toEqual({claimed:1,status:'succeeded'})
 const request=JSON.parse(String(ai.call.mock.calls[0][1]?.body))
 expect(JSON.parse(request.input)).toMatchObject({restaurant:'Cơm Tấm An Nhiên',lines:[],
  streetFoodEvidence:{source:'google_maps_category',label:'Street food restaurant'}})
 expect(new Ajv().compile(request.text.format.schema)(nameReply(nameProposal()))).toBe(true)
 await asUser()
 const profile=await read(id)
 expect(profile).toMatchObject({specialty:null,nameSpecialtyProposal:{name:'Cơm tấm',nameEvidence:'Cơm Tấm',menuContext:'absent'},
  associations:[],restaurantType:'street_food',menuProfile:'unknown',classification:{state:'succeeded',sourceRun:null}})
 expect(await search('com tam')).toEqual([])
 expect((await db.query('select * from private.dish_menu_evidence')).rows).toEqual([])
 expect((await db.query("select id from private.dish_names where key='com tam'")).rows).toEqual([])
 expect((await db.query('select source_run,source_raw from private.menu_dish_ai_targets')).rows).toEqual([{source_run:null,source_raw:[]}])
 // The live Helpeat reader selects its specialty and dishes exclusively through these associations.
 const consumer=await db.query(`select d.name,p.specialty_id from private.menu_dish_ai_targets t
  join private.menu_dish_ai_runs r on r.id=t.published_id and r.status='succeeded'
  join private.restaurant_dishes a on a.scope=t.scope and a.enabled
  join private.dish_names d on d.id=a.dish_id
  left join private.restaurant_dish_profiles p on p.scope=t.scope
  where t.establishment_id=$1 and r.result#>>'{restaurant_type,value}'='street_food'`,[id])
 expect(consumer.rows).toEqual([])
 await db.query('select private.refresh_restaurant_dishes($1)',[id])
 expect((await read(id)).revision).toBe(profile.revision)
 expect(await ai.run()).toEqual({claimed:0})
 await asUser(USER2)
 await expect(read(id)).rejects.toThrow('DISH_FORBIDDEN')
})

it('waits for an in-flight menu and uses place evidence after a terminal menu failure',async()=>{
 const place='ChIJNoMenuAfterFailure'
 const id=await add('Cơm Tấm An Nhiên',place)
 const req=crypto.randomUUID()
 await db.query("insert into public.rainminer_menu_jobs(establishment_id,place_id,request_id,status) values($1,$2,$3,'queued')",[id,place,req])
 await savePlaceCategory(id,place,'Ẩm thực đường phố')
 const ai=fakeAi(nameReply(nameProposal()))
 expect(await ai.run()).toEqual({claimed:0})
 await db.query("update public.rainminer_menu_jobs set status='failed' where request_id=$1",[req])
 expect(await ai.run()).toEqual({claimed:1,status:'succeeded'})
 await asUser()
 expect((await read(id)).nameSpecialtyProposal).toMatchObject({name:'Cơm tấm',menuContext:'absent'})
})

it('can cite a previously published, menu-supported type when a later extraction has no lines',async()=>{
 const place='ChIJPriorStreetType',restaurant='Cơm Tấm An Nhiên'
 const id=await add(restaurant,place)
 await save(id,place,'type-evidence-menu',[{placeId:place,placeName:restaurant,name:'Gỏi đu đủ',category:'Street food'}],[])
 await fakeAi({...nameReply(null),restaurant_type:{value:'street_food',name_evidence:null,rows:[1]},
  items:[item('dish',1,'Gỏi đu đủ')]}).run()
 const prior=(await db.query<{id:string}>('select published_id id from private.menu_dish_ai_targets')).rows[0].id
 await save(id,place,'empty-extraction',[],[])
 const ai=fakeAi(nameReply(nameProposal()))
 expect(await ai.run()).toEqual({claimed:1,status:'succeeded'})
 expect(JSON.parse(JSON.parse(String(ai.call.mock.calls[0][1]?.body)).input)).toMatchObject({lines:[],
  streetFoodEvidence:{source:'published_menu_type',reference:prior,historicalDishes:['Gỏi đu đủ']}})
 await asUser()
 expect(await read(id)).toMatchObject({nameSpecialtyProposal:{name:'Cơm tấm',menuContext:'absent'},specialty:null})
 expect((await db.query("select source_row from private.dish_menu_evidence where run_id='empty-extraction'")).rows).toEqual([])
})

it('admits no absent-menu work for a generic category or mismatched place evidence',async()=>{
 const place='ChIJWrongProfile'
 const id=await add('Cơm Tấm An Nhiên',place)
 const other=await add('Cơm Tấm Bình Minh','ChIJGenericCategory')
 await savePlaceCategory(id,place,'Street food restaurant','ChIJSomewhereElse')
 await savePlaceCategory(other,'ChIJGenericCategory','Restaurant')
 expect(await fakeAi(nameReply(nameProposal())).run()).toEqual({claimed:0})
 expect((await db.query('select * from private.menu_dish_ai_targets')).rows).toEqual([])
})

it('uses an incomplete menu without inserting an inferred plate or superseding a manual specialty',async()=>{
 const place='ChIJNameIncomplete', restaurant='Cơm Tấm An Nhiên'
 const id=await add(restaurant,place)
 const raw=[{placeId:place,placeName:restaurant,name:'Sườn',category:'Món ăn',
  description:'Street food stall – incomplete price list'}]
 const response={...nameReply(nameProposal('Cơm tấm','incomplete')),
  restaurant_type:{value:'street_food',name_evidence:null,rows:[1]},
 }
 await save(id,place,'partial-menu',raw,[])
 expect(await fakeAi(response).run()).toEqual({claimed:1,status:'succeeded'})
 await asUser()
 const proposed=await read(id)
 expect(proposed).toMatchObject({nameSpecialtyProposal:{nameEvidence:'Cơm Tấm',menuContext:'incomplete'},
  specialty:null,associations:[],unresolved:[{name:'Sườn',sourceRow:1}]})
 await db.query("select public.edit_restaurant_dishes($1,$2,'specialty',null,'Gỏi đu đủ')",[id,proposed.revision])
 await save(id,place,'new-partial-menu',[{...raw[0],price:30000}],[])
 expect(await fakeAi(response).run()).toEqual({claimed:1,status:'succeeded'})
 expect(await read(id)).toMatchObject({specialty:{name:'Gỏi đu đủ',origin:'manual',status:'confirmed'},nameSpecialtyProposal:null})
 expect(await search('com tam')).toEqual([])
})

it('retains the existing menu job when independent place evidence arrives later',async()=>{
 const place='ChIJSameMenuAfterPlaceDetails', restaurant='Cơm Tấm An Nhiên'
 const id=await add(restaurant,place)
 const raw=[{placeId:place,placeName:restaurant,name:'Cơm tấm sườn',category:'Món chính'}]
 await save(id,place,'same-menu',raw,[])
 const ai=fakeAi({...nameReply({name:'Cơm tấm',rows:[1],source_label:null,photo_title:null}),restaurant_type:unknownType})
 expect(await ai.run()).toEqual({claimed:1,status:'succeeded'})
 await savePlaceCategory(id,place,'Street food restaurant')
 expect(await ai.run()).toEqual({claimed:0})
 await asUser()
 expect(await read(id)).toMatchObject({specialty:{name:'Cơm tấm',evidence:{rows:[1]}},nameSpecialtyProposal:null})
 expect(await search('com tam')).toMatchObject([{establishmentId:id,kind:'specialty'}])
})

it.each(['Quán An Nhiên','Cơm tấm và Bún chả Hoàng Mai'])('preserves the AI abstention for %s',restaurant=>{
 const packet:MenuPacket={restaurant,lines:[],streetFoodEvidence:{source:'google_maps_category',reference:'saved',label:'Street food'}}
 expect(validateMenuClassification(nameReply(null),packet)).toEqual({
  ...nameReply(null),restaurant_type:{...independentType,independentEvidence:packet.streetFoodEvidence},
 })
})

it('keeps the proposed name but requires provenance fields and independent type evidence for a name-only offer',()=>{
 const line={id:1,name:'Bún chả',section:'Món chính',description:null,price:40000,currency:'VND',priceText:null,knownDrink:false}
 const packet:MenuPacket={restaurant:'Cơm Tấm An Nhiên',lines:[line]}
 const fromName={...nameReply(nameProposal('Cơm tấm','incomplete')),
  restaurant_type:{value:'street_food',name_evidence:'Cơm Tấm',rows:[1]}}
 expect(validateMenuClassification(fromName,packet)).toMatchObject({specialty:null,rejections:[{reason:'unverified_street_food'}]})
 const verified={...packet,streetFoodEvidence:{source:'google_maps_category' as const,reference:'saved',label:'Street food'}}
 for(const specialty of [
  nameProposal('Cơm tấm','absent'),nameProposal('Cơm tấm','contradictory'),
  {...nameProposal('Cơm tấm','incomplete'),rows:[1]},nameProposal('Bún chả','incomplete'),
 ]) expect(validateMenuClassification(nameReply(specialty),verified)).not.toHaveProperty('nameSpecialtyProposal')
 expect(validateMenuClassification(nameReply(null),verified)).not.toHaveProperty('nameSpecialtyProposal')
 const grounded={...verified,lines:[{...line,name:'Cơm tấm sườn'}]}
 expect(validateMenuClassification(nameReply(nameProposal('Cơm tấm','incomplete')),grounded))
  .toMatchObject({nameSpecialtyProposal:{name:'Cơm tấm',menuContext:'incomplete'}})
 expect(validateMenuClassification(nameReply({name:'Cơm tấm',rows:[1],source_label:null,photo_title:null}),grounded)
  .specialty).toEqual({name:'Cơm tấm',rows:[1]})
})

it('recognizes a new Bún bò, shares a single AI call, retains raw data and accent-insensitive search',async()=>{
 expect((await db.query("select id from private.dish_names where key='bun bo'")).rowCount).toBe(0)
 const first=await add(bun.establishment,bun.placeId), second=await add(bun.establishment,bun.placeId,ORG2)
 await Promise.all([
  save(first,bun.placeId,bun.runId,bun.raw,[4,5,6,7]),
  save(second,bun.placeId,'same-content-other-run',bun.raw.map(row=>({...row,scrapedAt:'different'})),[4,5,6,7]),
 ])
 await asUser()
 expect((await read(first)).classification).toMatchObject({state:'queued',stale:false})
 expect(await search('bun bo')).toEqual([])
 const ai=fakeAi({...bunResult,items:[
  ...bunResult.items, item('non_food',1), item('dish',4,'CocaCola'), item('dish',9,'Plats inventés'),
  item('dish',999,'Phở'), item('dish',8,'Bún với thịt bò (gân bò)'),
 ]})
 const work=await Promise.all([ai.run(),ai.run()])
 expect(work).toContainEqual({claimed:1,status:'succeeded'})
 expect(ai.call).toHaveBeenCalledTimes(1)
 const payload=JSON.parse(String(ai.call.mock.calls[0][1]?.body))
 const packet=JSON.parse(payload.input) as MenuPacket
 expect(packet.restaurant).toBe(bun.establishment)
 expect(packet.lines).toHaveLength(12)
 expect(packet.lines[1]).toMatchObject({section:bun.raw[1].category,price:bun.raw[1].price,priceText:bun.raw[1].priceText})
 expect(payload.text.format.strict).toBe(true)

 const profile=await read(first)
 expect(profile).toMatchObject({menuProfile:'specialized',restaurantType:'unknown'})
 const stored=(await db.query('select raw_response,result from private.menu_dish_ai_runs')).rows[0]
 expect(JSON.parse(stored.raw_response).output[0].content[0].text).toContain('Bún bò')
 expect(profile).not.toHaveProperty('raw_response')
 expect(profile.specialty).toMatchObject({name:'Bún bò',status:'proposed',evidence:{rows:[1,2]}})
 expect(profile.classification?.specialtyNeedsConfirmation).toBe(false)
 expect(profile.associations.find(a=>a.name==='Bún bò')).toMatchObject({status:'proposed',evidence:[
  {sourceRow:1,name:'Bún bò'},{sourceRow:2,name:'Bún bò giò'},
 ]})
 expect(profile.unresolved).toHaveLength(5)
 expect(profile.unresolved).toEqual(expect.arrayContaining([
  expect.objectContaining({name:'Đặc biệt',reason:'other'}),
  expect.objectContaining({name:'BÒ (GÂN)',reason:'other'}),
 ]))
 for(const term of ['bun bo','Bún bò'])
  expect(await search(term)).toMatchObject([{establishmentId:first,dish:'Bún bò',kind:'specialty'}])
 expect(await search('Bún bò giò')).toEqual([])
 expect(await search('Bún với thịt bò (gân bò)')).toMatchObject([{establishmentId:first,kind:'menu'}])
 expect(await search('CocaCola')).toEqual([])
 expect(await search('Plats inventés')).toEqual([])
 await asUser(USER2)
 expect((await read(second)).associations.map(a=>a.id)).toEqual(profile.associations.map(a=>a.id))
 expect((await search('bún bò')).map(m=>m.establishmentId)).toEqual([second])
 await asUser()
 await save(first,bun.placeId,'unchanged-seen-again',bun.raw,[4,5,6,7])
 expect((await read(first)).classification).toMatchObject({state:'succeeded',sourceRun:'unchanged-seen-again',stale:false})
 expect(await ai.run()).toEqual({claimed:0})
 expect(ai.call).toHaveBeenCalledTimes(1)
 expect((await db.query('select raw from public.rainminer_menu_jobs where run_id=$1',[bun.runId])).rows[0].raw).toEqual(bun.raw)
})

it.each(['menu','restaurant_name'])('preserves the declared Bánh căn provenance for a %s response',async basis=>{
 const id=await add(savedMenu.establishment,savedMenu.placeId)
 await asUser()
 await save(id,savedMenu.placeId,savedMenu.runId,savedMenu.raw,[2,3,4,16])
 const specialty=basis==='restaurant_name'
  ? {...nameProposal('Bánh căn','incomplete'),rows:[1,5,6]} : banhResult.specialty
 const mislabeled={...banhResult,specialty,items:banhResult.items.map(entry=>entry.row===15?item('dish',15,'KHĂN LẠNH'):entry)}
 expect(await fakeAi(mislabeled).run()).toEqual({claimed:1,status:'succeeded'})
 const original=await read(id)
 if (basis==='restaurant_name') {
  expect(original).toMatchObject({
   specialty:null,nameSpecialtyProposal:null,unverifiedSpecialty:{name:'Bánh căn',basis:'restaurant_name'},
  })
  return
 }
 expect(original.specialty).toMatchObject({name:'Bánh căn',evidence:{rows:[1,5,6]}})
 expect(original.nameSpecialtyProposal).toBeNull()
 expect(original.associations).toHaveLength(1)
 expect(original.associations[0].evidence.map(e=>e.sourceRow)).toEqual([1,5,6])
 const archived=await db.query<{source_row:number;reason:string;original:unknown}>(
  'select source_row,reason,original from private.dish_menu_evidence where run_id=$1 order by source_row',[savedMenu.runId])
 expect(archived.rows.map(r=>r.original)).toEqual(savedMenu.raw)
 expect(archived.rows.filter(r=>r.reason==='beverage').map(r=>r.source_row)).toEqual([2,3,4,16])
 expect(archived.rows.filter(r=>r.reason==='non_food').map(r=>r.source_row)).toEqual([15])
 expect(original.unresolved).toHaveLength(8)
 expect(original.unresolved).toContainEqual(expect.objectContaining({sourceRow:14,name:'XÍU MẠI',reason:'other'}))
 expect(await search('xiu mai')).toEqual([])
 expect(await search('Khan lanh')).toEqual([])
 expect(await search('tra da')).toEqual([])
 for(const term of ['banh can','Bánh căn'])
  expect(await search(term)).toMatchObject([{establishmentId:id,dish:'Bánh căn',kind:'specialty'}])
 await db.query("select public.edit_restaurant_dishes($1,$2,'specialty',$3)",[id,original.revision,original.specialty!.id])
 const changed=savedMenu.raw.map((r:Record<string,unknown>,i:number)=>i===0?{...r,price:60000}:r)
 await save(id,savedMenu.placeId,'new-prices',changed,[2,3,4,16])
 expect((await read(id)).classification).toMatchObject({state:'queued',stale:true})
 expect((await search('banh can'))[0].stale).toBe(true)
 const updated={...banhResult,specialty:null}
 expect(await fakeAi(updated).run()).toEqual({claimed:1,status:'succeeded'})
 const valid=await read(id)
 expect(valid.specialty).toMatchObject({name:'Bánh căn',origin:'manual',status:'confirmed'})
 expect(valid.classification?.specialtyNeedsConfirmation).toBe(false)
 const newer=changed.map((r:Record<string,unknown>,i:number)=>i===0?{...r,price:65000}:r)
 await save(id,savedMenu.placeId,'unverified-prices',newer,[2,3,4,16])
 const ai=fakeAi({unexpected:'missing specialty field'})
 expect(await ai.run()).toMatchObject({claimed:1,status:'failed',error:'MENU_AI_INVALID_RESULT'})
 const rejected=await read(id)
 expect(rejected.associations).toEqual(valid.associations)
 expect(rejected.specialty).toEqual(valid.specialty)
 expect(rejected.classification).toMatchObject({state:'failed',stale:true,sourceRun:'unverified-prices'})
 expect(rejected).toMatchObject({menuProfile:'specialized',restaurantType:'unknown'})
 const failure=(await db.query("select error_code,raw_response from private.menu_dish_ai_runs where status='failed'")).rows[0]
 expect(failure.error_code).toBe('MENU_AI_INVALID_RESULT')
 expect(JSON.parse(failure.raw_response).output[0].content[0].text).toContain('missing specialty field')
 expect(await ai.run()).toEqual({claimed:0})
 expect(ai.call).toHaveBeenCalledTimes(1)
 await db.query("select public.edit_restaurant_dishes($1,$2,'remove',$3)",[id,rejected.revision,original.specialty!.id])
 await save(id,savedMenu.placeId,'new-prices-after-removal',newer.map((r,i)=>i===0?{...r,price:70000}:r),[2,3,4,16])
 expect(await fakeAi(banhResult).run()).toMatchObject({status:'succeeded'})
 const manuallyRemoved=await read(id)
 expect(manuallyRemoved.specialty).toBeNull()
 expect(manuallyRemoved.associations).toEqual([])
 expect(manuallyRemoved.classification?.specialtyNeedsConfirmation).toBe(false)
 expect(await search('banh can')).toEqual([])
})

it('does not reclaim an unknown paid attempt and keeps the service RPCs private',async()=>{
 const id=await add(bun.establishment,bun.placeId)
 await save(id,bun.placeId,bun.runId,bun.raw,[4,5,6,7])
 const claim=await workerRpc('claim_menu_dish_ai',{})
 expect(claim.data).toHaveLength(1)
 await db.exec("update private.menu_dish_ai_runs set lease_until=now()-interval '1 second'")
 const ai=fakeAi(bunResult)
 expect(await ai.run()).toEqual({claimed:0})
 expect(ai.call).not.toHaveBeenCalled()
 await asUser()
 expect((await read(id)).classification).toMatchObject({state:'failed',stale:false})
 expect((await db.query("select has_function_privilege('authenticated','public.claim_menu_dish_ai()','execute') client")).rows[0]).toEqual({client:false})
})

it('keeps pre-activation content out of the queue even when it is saved again under a new run',async()=>{
 await db.exec('update private.menu_dish_ai_settings set enabled=false')
 const id=await add(bun.establishment,bun.placeId)
 await save(id,bun.placeId,bun.runId,bun.raw,[4,5,6,7])
 await db.exec("update private.menu_dish_ai_settings set enabled=true,enabled_since=clock_timestamp()")
 await db.query('select private.refresh_restaurant_dishes($1)',[id])
 await save(id,bun.placeId,'duplicate-old-content',bun.raw,[4,5,6,7])
 const ai=fakeAi(bunResult)
 expect(await ai.run()).toEqual({claimed:0})
 expect(ai.call).not.toHaveBeenCalled()
 const changed=bun.raw.map((row,i)=>i===0?{...row,price:51000}:row)
 await save(id,bun.placeId,'new-content',changed,[4,5,6,7])
 expect(await ai.run()).toEqual({claimed:1,status:'succeeded'})
 expect(await ai.run()).toEqual({claimed:0})
 expect(ai.call).toHaveBeenCalledTimes(1)
})

it('keeps the newest menu pending when an older worker finishes late',async()=>{
 const id=await add(bun.establishment,bun.placeId)
 await save(id,bun.placeId,'first-menu',bun.raw,[4,5,6,7])
 const claim=await workerRpc('claim_menu_dish_ai',{})
 const [job]=claim.data as {id:string;lease_id:string;packet:MenuPacket}[]
 const newer=bun.raw.map((row,i)=>i===0?{...row,priceText:'Prix mis à jour'}:row)
 await save(id,bun.placeId,'newer-menu',newer,[4,5,6,7])
 expect((await workerRpc('finish_menu_dish_ai',{
  p_id:job.id,p_lease:job.lease_id,p_result:validateMenuClassification(bunResult,job.packet),p_usage:null,p_error:null,
 })).data).toBe('succeeded')
 await asUser()
 expect((await read(id)).classification).toMatchObject({sourceRun:'newer-menu',state:'queued'})
 expect(await search('bun bo')).toEqual([])
 expect(await fakeAi(bunResult).run()).toEqual({claimed:1,status:'succeeded'})
 expect((await read(id)).classification).toMatchObject({sourceRun:'newer-menu',state:'succeeded',stale:false})
})

it('keeps a choice with no usable citations as unverified and defaults invalid items to Other',()=>{
 const packet:MenuPacket={restaurant:bun.establishment,lines:bun.raw.map((r,i)=>({
  id:i+1,name:r.name,section:r.category,description:r.description,price:r.price,priceText:r.priceText,currency:r.currency,knownDrink:[4,5,6,7].includes(i+1),
 }))}
 for(const specialty of [
  {name:'Bún bò',rows:[999]}, {name:'Bún bò',rows:[4]}, {name:'Bún bò',rows:[]},
 ]) expect(validateMenuClassification({...bunResult,specialty},packet)).toMatchObject({
  specialty:null,unverifiedSpecialty:{name:specialty.name,basis:'menu'},
 })
 const request=menuAiRequest(packet,'configured-mini',1500)
 expect(request).toMatchObject({model:'configured-mini',store:false,max_output_tokens:1500})
 expect(menuAiRequest(packet,'gpt-5.4-mini-2026-03-17')).toMatchObject({
  model:'gpt-5.4-mini-2026-03-17',reasoning:{effort:'low'},store:false,max_output_tokens:6000,
 })
 expect(request.instructions).toMatch(/Lis d’abord le nom du restaurant[\s\S]+Si le menu contredit le plat annoncé, écarte-le/)
 expect(request.instructions).toContain('2. PROFIL DE LA CARTE — menu_profile')
 expect(request.instructions).toContain('3. TYPE DE RESTAURANT — restaurant_type')
 const validateSchema=new Ajv().compile(request.text.format.schema)
 expect(validateSchema({...bunResult,specialty:{...bunResult.specialty,photo_title:null,source_label:null}})).toBe(true)
 expect(validateSchema({...bunResult,restaurant_type:{...unknownType,value:'specialized'}})).toBe(false)
 const incomplete=validateMenuClassification({specialty:bunResult.specialty,items:[
  item('dish',8,'Bún với thịt bò (gân bò)'), item('non_food',8), item('dish',999,'Phở'),
  {row:9,kind:'dish',name:42}, item('dish',5,'Trà đá'),
 ]},packet)
 expect(incomplete.specialty).toEqual(bunResult.specialty)
 expect(incomplete.menu_profile).toEqual(unknownProfile)
 expect(incomplete.restaurant_type).toEqual(unknownType)
 expect(incomplete.items).toHaveLength(12)
 expect(incomplete.items).toEqual(expect.arrayContaining([item('other',3),item('other',8),item('other',9),item('drink',5)]))
 const withoutItems=validateMenuClassification({specialty:bunResult.specialty,items:null},packet)
 expect(withoutItems.specialty).toEqual(bunResult.specialty)
 expect(withoutItems.items[0]).toEqual(item('dish',1,'Bún bò'))
 expect(()=>validateMenuClassification({specialty:null,items:null},packet)).toThrow('MENU_AI_INVALID_RESULT')
})

it('offers a clear secondary dish for a mixed menu while leaving its specialty to confirm',async()=>{
 const place='ChIJmixed-menu'
 const id=await add('Bistro du marché',place)
 const menu=[
  {placeId:place,placeName:'Bistro du marché',name:'Bún bò',category:'Plats'},
  {placeId:place,placeName:'Bistro du marché',name:'Pizza Margherita',category:'Pizzas'},
  {placeId:place,placeName:'Bistro du marché',name:'Option du jour',category:'Suppléments'},
  {placeId:place,placeName:'Bistro du marché',name:'Formule famille pour quatre',category:'À partager'},
 ]
 await save(id,place,'mixed-menu',menu,[])
 const menu_profile={value:'varied',rows:[1,2],sections:[]}
 const restaurant_type={value:'family_dining',name_evidence:null,rows:[4]}
 expect(await fakeAi({
  specialty:null,menu_profile,restaurant_type,
  items:[item('dish',1,'Bún bò'),item('dish',2,'Pizza Margherita')],
 }).run()).toMatchObject({status:'succeeded'})
 await asUser()
 const profile=await read(id)
 expect(profile.specialty).toBeNull()
 expect(profile.classification?.specialtyNeedsConfirmation).toBe(true)
 expect(profile.unresolved).toEqual(expect.arrayContaining([expect.objectContaining({sourceRow:3,name:'Option du jour',reason:'other'})]))
 expect(await search('bun bo')).toMatchObject([{establishmentId:id,kind:'menu'}])
 expect(await search('Option du jour')).toEqual([])
 expect((await db.query('select result from private.menu_dish_ai_runs')).rows[0].result).toMatchObject({menu_profile,restaurant_type})
})

it('publishes the model type from distinct dishes and checks every source reference',async()=>{
 const place='ChIJvaried-menu'
 const restaurant='Bistro du marché'
 const id=await add(restaurant,place)
 const raw=[
  {placeId:place,placeName:restaurant,name:'Tom Yum',category:'Soupes'},
  {placeId:place,placeName:restaurant,name:'Pizza Margherita',category:'Pizzas'},
  {placeId:place,placeName:restaurant,name:'Trà đá',category:'Đồ uống'},
 ]
 const menu_profile={value:'varied',rows:[1,2],sections:[]}
 const restaurant_type={value:'family_dining',name_evidence:null,rows:[1,2]}
 const response={specialty:null,menu_profile,restaurant_type,items:[item('dish',1,'Tom Yum'),item('dish',2,'Pizza Margherita')]}
 await save(id,place,'varied-menu',raw,[3])
 const ai=fakeAi(response)
 expect(await ai.run()).toMatchObject({status:'succeeded'})
 await asUser()
 expect(await read(id)).toMatchObject({menuProfile:'varied',restaurantType:'family_dining'})
 expect(await search('Tom Yum')).toMatchObject([{establishmentId:id,kind:'menu'}])
 const packet=JSON.parse(String(ai.call.mock.calls[0][1]?.body)).input
 for(const rows of [[1,99],[1,1],[1,3],[]]) {
  const result=validateMenuClassification({...response,restaurant_type:{...restaurant_type,rows}},JSON.parse(packet))
  expect(result).toMatchObject({menu_profile,restaurant_type:unknownType})
 }
 expect(validateMenuClassification({...response,restaurant_type:unknownType},JSON.parse(packet)).restaurant_type).toEqual(unknownType)
})

it('shares an exact published v6 result without requesting an extra classification in v8',async()=>{
 const first=await add(bun.establishment,bun.placeId)
 const second=await add(bun.establishment,bun.placeId,ORG2)
 await save(first,bun.placeId,bun.runId,bun.raw,[4,5,6,7])
 const ai=fakeAi(bunResult)
 expect(await ai.run()).toMatchObject({status:'succeeded'})
 await db.exec("update private.menu_dish_ai_runs set contract='menu-dish-ai-v6'")
 await save(second,bun.placeId,'v6-menu-reused',bun.raw,[4,5,6,7])
 expect(await ai.run()).toEqual({claimed:0})
 expect(ai.call).toHaveBeenCalledTimes(1)
 expect((await db.query('select contract from private.menu_dish_ai_runs')).rows).toEqual([{contract:'menu-dish-ai-v6'}])
 await asUser(USER2)
 expect(await read(second)).toMatchObject({specialty:{name:'Bún bò'},classification:{state:'succeeded'}})
})

it('prefers the current publication when a v9 result exists for the same menu',async()=>{
 const id=await add(bun.establishment,bun.placeId)
 await save(id,bun.placeId,bun.runId,bun.raw,[4,5,6,7])
 const ai=fakeAi({...bunResult,restaurant_type:{value:'street_food',name_evidence:null,rows:[1,2]}})
 expect(await ai.run()).toMatchObject({status:'succeeded'})
 const old=await db.query<{id:string}>(`insert into private.menu_dish_ai_runs(place_id,fingerprint,model,contract,packet,status,result,finished_at)
  select place_id,fingerprint,model,'menu-dish-ai-v9',packet,status,
  jsonb_set(result,'{restaurant_type}', $1::jsonb),finished_at from private.menu_dish_ai_runs where contract=$2 returning id`,
  [unknownType,CONTRACT])
 await db.query('update private.menu_dish_ai_targets set run_id=$1,published_id=$1',[old.rows[0].id])
 await asUser()
 expect((await read(id)).restaurantType).toBe('unknown')
 await db.query('select private.refresh_restaurant_dishes($1)',[id])
 expect(await read(id)).toMatchObject({
  restaurantType:'street_food',specialty:{name:'Bún bò',status:'proposed'},classification:{state:'succeeded',stale:false},
 })
 expect(await ai.run()).toEqual({claimed:0})
 expect(ai.call).toHaveBeenCalledTimes(1)
})

it('publishes a menu-backed specialty without a restaurant name match and keeps uncertain restaurant type separate',async()=>{
 const place='ChIJspecialized-menu'
 const restaurant='Quán Hoàng Mai'
 const id=await add(restaurant,place)
 const entries=[
  ['Tôm thịt','BÁNH XÈO'],
  ['Hải sản','BÁNH XÈO'],
  ['Trà đá','Đồ uống'],
  ['Rau sống','Gọi thêm'],
 ]
 const raw=entries.map(([name,category])=>({placeId:place,placeName:restaurant,name,category}))
 const specialty={name:'Bánh xèo',rows:[1,2]}
 const menu_profile={value:'specialized',rows:[],sections:['BÁNH XÈO']}
 await save(id,place,'specialized-menu',raw,[3])
 expect(await fakeAi({
  specialty,menu_profile,restaurant_type:{value:'street_food',name_evidence:'vỉa hè',rows:[]},items:[],
 }).run()).toMatchObject({status:'succeeded'})
 await asUser()
 expect((await read(id)).specialty).toMatchObject({name:'Bánh xèo',evidence:{rows:[1,2]}})
 expect(await search('banh xeo')).toMatchObject([{establishmentId:id,kind:'specialty'}])
 expect((await db.query('select contract,result from private.menu_dish_ai_runs')).rows[0]).toMatchObject({
  contract:CONTRACT,result:{specialty,menu_profile,restaurant_type:unknownType},
 })
})

it('checks menu profile and restaurant type independently from the chosen specialty',()=>{
 const packet:MenuPacket={restaurant:'Quán vỉa hè Hoa',lines:[
  {id:1,name:'Tôm thịt',section:'Bánh xèo',description:null,price:30000,currency:'VND',priceText:null,knownDrink:false},
  {id:2,name:'Trà đá',section:'Đồ uống',description:null,price:null,currency:'VND',priceText:null,knownDrink:true},
  {id:3,name:'Rau sống',section:'Gọi thêm',description:null,price:null,currency:'VND',priceText:null,knownDrink:false},
 ]}
 const menu_profile={value:'specialized',rows:[],sections:['Bánh xèo']}
 const street={value:'street_food',name_evidence:'Quán vỉa hè',rows:[1]}
 const specialty={name:'Bánh xèo',rows:[1]}
 expect(validateMenuClassification({specialty,menu_profile,restaurant_type:street,items:[]},packet))
  .toMatchObject({specialty,menu_profile,restaurant_type:street})
 for(const wrongProfile of [
  {value:'specialized',rows:[99],sections:[]},
  {value:'specialized',rows:[2],sections:['Bánh xèo']},
  {value:'specialized',rows:[3],sections:[]},
  {value:'specialized',rows:[],sections:['Rubrique inventée']},
 ]) expect(validateMenuClassification({specialty,menu_profile:wrongProfile,restaurant_type:street,items:[]},packet))
  .toMatchObject({specialty,menu_profile:unknownProfile,restaurant_type:street})
 expect(validateMenuClassification({specialty,menu_profile,restaurant_type:{...street,rows:[99]},items:[]},packet))
  .toMatchObject({specialty,restaurant_type:unknownType})
})

it('retains enough specialty evidence and records each discarded citation',()=>{
 const packet:MenuPacket={restaurant:'Le Marché',lines:[
  {id:1,name:'Bánh xèo',section:'Carte',description:null,price:null,currency:null,priceText:null,knownDrink:false},
  {id:2,name:'Đặc biệt',section:'Carte',description:'Bánh xèo',price:null,currency:null,priceText:null,knownDrink:false},
  {id:3,name:'Trà đá',section:'Boissons',description:null,price:null,currency:null,priceText:null,knownDrink:true},
  {id:4,name:'Tom Yum',section:'Bánh xèo',description:null,price:null,currency:null,priceText:null,knownDrink:false},
  {id:5,name:'Bánh xèo',section:'Gọi thêm',description:null,price:null,currency:null,priceText:null,knownDrink:false},
 ]}
 const proposed={
  menu_profile:{value:'specialized',rows:[1],sections:['Carte','Section inexistante']},
  restaurant_type:unknownType,items:[item('dish',4,'Tom Yum')],
 }
 expect(validateMenuClassification({...proposed,specialty:{name:'Bánh xèo',rows:[1,2,1,9]}},packet)).toMatchObject({
  specialty:{name:'Bánh xèo',rows:[1,2]},
  menu_profile:{value:'specialized',rows:[1],sections:['Carte']},
  rejections:expect.arrayContaining([
   {field:'menu_profile',reason:'invalid_section',section:'Section inexistante'},
   {field:'specialty',reason:'duplicate_reference',row:1},
   {field:'specialty',reason:'invalid_reference',row:9},
  ]),
 })
 for(const row of [3,5]) {
  expect(validateMenuClassification({...proposed,specialty:{name:'Bánh xèo',rows:[1,row]}},packet)).toMatchObject({
   specialty:{name:'Bánh xèo',rows:[1]},rejections:expect.arrayContaining([{field:'specialty',reason:'excluded_or_option',row}]),
  })
 }
 expect(validateMenuClassification({...proposed,specialty:{name:'Bánh xèo',rows:[3,5,9]}},packet)).toMatchObject({
  specialty:null,unverifiedSpecialty:{name:'Bánh xèo',basis:'menu'},
  rejections:expect.arrayContaining([{field:'specialty',reason:'insufficient_evidence'}]),
 })
})

it.each(['dish','other'] as const)('keeps Tuý Phong specialty and the available citations selected by the model (%s)',kind=>{
 const lines:MenuPacket['lines']=[
  {id:1,name:'BÁNH CUỐN TRUYỀN THỐNG',section:'BÁNH CUỐN TÚY PHONG',description:null,price:30000},
  {id:12,name:'BÁNH CUỐN TRỨNG LÒNG ĐÀO',section:'BÁNH CUỐN TUÝ PHONG',description:null,price:35000},
  {id:13,name:'BÁNH CUỐN TRỨNG CỦA',section:'BÁNH CUỐN TUÝ PHONG',description:'(THỊT NƯỚNG+CHẢ)',price:35000},
  {id:14,name:'BÁNH ƯỚT TRUYỀN THỐNG',section:'BÁNH CUỐN TUÝ PHONG',description:null,price:30000},
 ].map(line=>({...line,currency:'VND',priceText:null,knownDrink:false}))
 const packet:MenuPacket={restaurant:'Bánh cuốn Tuý Phong-Nha Trang',lines}
 const response={
  specialty:{name:'Bánh cuốn',rows:[1,12,13,14]},
  items:kind==='dish'?[item('dish',14,'BÁNH ƯỚT TRUYỀN THỐNG')]:[],
 }
 const valid=validateMenuClassification(response,packet)
 expect(valid.specialty).toEqual({name:'Bánh cuốn',rows:[1,12,13,14]})
 expect(valid.rejections).toBeUndefined()
})

it('only indexes complete names and keeps labels from explicit option sections in Other',async()=>{
 const place='ChIJmixed-secondary-labels'
 const restaurant='Bistro des Halles'
 const id=await add(restaurant,place)
 const entries=[
  ['Đặc biệt (lớn)','Plats'],
  ['Thập cẩm','Món chính'],
  ['Assortiment de la maison','Carte'],
  ['Mixed platter, large','Main courses'],
  ['Combo A','Carte'],
  ['Crevettes grillées','Garnitures'],
  ['Tofu croustillant','Món ăn kèm / Side dishes'],
  ['Assortiment de fromages','Entrées'],
  ['Pizza Margherita spéciale','Plats'],
  ['Tom Yum','Main courses'],
  ['Crêpe au caramel','Desserts du jour'],
 ]
 const raw=entries.map(([name,category])=>({placeId:place,placeName:restaurant,name,category}))
 const items=raw.map((line,i)=>item('dish',i+1,line.name))
 await save(id,place,'mixed-secondary-labels',raw,[])
 expect(await fakeAi({specialty:null,items}).run()).toEqual({claimed:1,status:'succeeded'})
 await asUser()
 const profile=await read(id)
 expect(profile.unresolved.map(row=>row.sourceRow).sort((a,b)=>a-b)).toEqual([1,2,3,4,5,6,7])
 for(const [name] of entries.slice(0,7)) expect(await search(name)).toEqual([])
 for(const [name] of entries.slice(7)) expect(await search(name)).toMatchObject([{establishmentId:id,kind:'menu'}])
 expect(await search('crepe au caramel')).toMatchObject([{establishmentId:id,kind:'menu'}])
})

it('uses an archived menu photo for missing context, preserves the raw rows and reuses the result',async()=>{
 const place='ChIJbroken-rice-test'
 const restaurant='Cơm tấm 82 Trịnh Phong'
 const id=await add(restaurant,place)
 const second=await add(restaurant,place,ORG2)
 const image='https://lh3.googleusercontent.com/gps-cs-s/saved-menu-page'
 const raw=['CHICKEN THIGH','SPECIAL','FRIED EGG','Trà đá'].map(name=>({
  placeId:place,placeName:restaurant,name,menuImageUrl:image+'=w2048-h2048-k-no',
 }))
 await save(id,place,'saved-broken-rice-menu',raw,[4])
 const proposal={specialty:{name:'Cơm tấm',rows:[1,2],photo_title:'CƠM TẤM 82 TRỊNH PHONG'},
  menu_profile:unknownProfile,restaurant_type:unknownType,items:[]}
 const model=fakeAi(proposal)
 const http=vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{
  if(String(url)===image+'=w768-h768-k-no') {
   expect(init).toMatchObject({redirect:'error'})
   expect(init?.headers).toBeUndefined()
   return new Response(new Uint8Array([255,216,255,217]),{headers:{'content-type':'image/jpeg'}})
  }
  return model.call(url,init)
 })
 expect(await advanceMenuDishAi(workerRpc,'simulated-credential',http)).toEqual({claimed:1,status:'succeeded'})
 const request=JSON.parse(String(model.call.mock.calls[0][1]?.body))
 const content=request.input[0].content
 expect(content[1]).toMatchObject({type:'input_image',detail:'low',image_url:'data:image/jpeg;base64,/9j/2Q=='})
 expect(JSON.parse(content[0].text)).toMatchObject({restaurant,photoRows:[1,2,3]})
 await asUser()
 expect(await read(id)).toMatchObject({
  specialty:{name:'Cơm tấm',status:'proposed',evidence:{rows:[1,2]}},
  associations:[{name:'Cơm tấm',evidence:[{photo:raw[0].menuImageUrl},{photo:raw[1].menuImageUrl}]}],
  unresolved:[{name:'FRIED EGG',reason:'other'}],
 })
 const stored=(await db.query('select result from private.menu_dish_ai_runs')).rows[0]
 expect(stored).toMatchObject({result:{specialty:{photoTitle:proposal.specialty.photo_title}}})
 const archived=(await db.query('select original from private.dish_menu_evidence where run_id=$1 order by source_row',['saved-broken-rice-menu'])).rows
 expect(archived).toEqual(raw.map(original=>({original})))
 for(const term of ['com tam','Cơm tấm']) expect(await search(term)).toMatchObject([{establishmentId:id,kind:'specialty'}])
 expect(await search('SPECIAL')).toEqual([])
 expect(await search('Trà đá')).toEqual([])

 await save(second,place,'same-page-resized',raw.map(row=>({...row,menuImageUrl:image+'=w1200-h1200-k-no'})),[4])
 expect(await advanceMenuDishAi(workerRpc,'simulated-credential',http)).toEqual({claimed:0})
 expect(http).toHaveBeenCalledTimes(2)
 expect(model.call).toHaveBeenCalledTimes(1)
 await asUser(USER2)
 expect(await search('com tam')).toMatchObject([{establishmentId:second,kind:'specialty'}])
})

it('keeps the specialty and drops the optional photo reference when unavailable',async()=>{
 const packet:MenuPacket={
  restaurant:'Quán Bánh xèo',
  lines:['Tôm thịt','Thập cẩm','Trà đá','Hải sản'].map((name,i)=>({
   id:i+1,name,section:null,description:null,price:null,priceText:null,currency:null,knownDrink:i===2,
  })),
  photo:{url:'https://lh3.googleusercontent.com/gps-cs-s/saved-menu-page',rows:[1,2,3]},
 }
 const specialty={name:'Bánh xèo',rows:[1,2],photo_title:'BÁNH XÈO'}
 const reply={specialty,menu_profile:unknownProfile,restaurant_type:unknownType,items:[]}
 expect(validateMenuClassification(reply,packet).specialty).toMatchObject({name:'Bánh xèo',rows:[1,2],photoTitle:'BÁNH XÈO'})
 expect(validateMenuClassification({...reply,specialty:{...specialty,rows:[1,3]}},packet).specialty)
  .toMatchObject({name:'Bánh xèo',rows:[1]})
 expect(validateMenuClassification(reply,{...packet,restaurant:'Le Marché'}).specialty)
  .toMatchObject({name:'Bánh xèo',rows:[1,2]})

 const model=fakeAi(reply)
 const http=vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>String(url).startsWith('https://lh3.')
  ? new Response(null,{status:404}) : model.call(url,init))
 expect((await classifyMenuWithAi(packet,'gpt-5.4-nano','simulated-credential',http)).result.specialty)
  .toEqual({name:'Bánh xèo',rows:[1,2]})
 expect(http).toHaveBeenCalledTimes(2)
 expect(model.call).toHaveBeenCalledTimes(1)
 expect(typeof JSON.parse(String(model.call.mock.calls[0][1]?.body)).input).toBe('string')
 const invalidPhoto={...packet,photo:{rows:[1,2],url:'https://lh3.googleusercontent.com.example.com/gps-cs-s/photo'}}
 await classifyMenuWithAi(invalidPhoto,'gpt-5.4-nano','simulated-credential',http)
 expect(http).toHaveBeenCalledTimes(3)
})

it('preserves the name chosen by the model without rewriting annotations',()=>{
 const packet:MenuPacket={restaurant:'Cơm Gà Hà',lines:[{
  id:7,name:'CƠM GÀ',section:'COM - RICE',description:'Chicken rice\nКурица с рисом',
  price:40000,priceText:null,currency:null,knownDrink:false,
 }]}
 for(const name of ['Cơm gà (chicken rice)','Cơm gà (các món cơm gà)','Cơm gà (chay)']) {
  expect(validateMenuClassification({specialty:{name,rows:[7]},items:[]},packet).specialty).toEqual({name,rows:[7]})
 }
})

it('retains multilingual source labels without choosing an alternative specialty',()=>{
 const packet:MenuPacket={restaurant:'CƠM TẤM NGON',lines:[
  ['Cơm sườn','Broken rice with grilled pork chop'],
  ['Cơm gà nướng','Broken rice with grilled chicken'],
  ['Canh khổ qua','Soup served with broken rice'],
 ].map(([name,description],i)=>({
  id:i+1,name,description,section:null,price:null,priceText:null,currency:null,knownDrink:false,
 }))}
 const result=(rows:number[],source_label='Broken rice')=>validateMenuClassification({
  specialty:{name:'Cơm tấm',rows,source_label,photo_title:null},items:[],
 },packet)
 expect(result([1,2]).specialty).toEqual({name:'Cơm tấm',rows:[1,2],sourceLabel:'Broken rice'})
 expect(result([1,3]).specialty).toMatchObject({name:'Cơm tấm',rows:[1,3]})
})

it('sends the main dishes in their saved order and publishes the model choice',async()=>{
 const place='ChIJordered-main-dishes'
 const restaurant='Bún Thịt Nướng - Nem Ninh Hoà CÔ PHƯỚC'
 const entries=[
  ["Bún thịt nướng","Món chính","Grilled Meat Noodles / 구운 고기 국수",35000,"35k"],
  ["Nem phần Ninh Hòa","Món chính","Ninh Hoa Traditional Nem / 닌호아 전통 넴",50000,"50k"],
  ["Nem chua","An kèm","Sour Nem / 신맛 나는 넴",5000,"5k/cái"],
  ["Chả lụa","An kèm","Cha Lua",5000,"5k/cái"],
  ["Nem NH đặc biệt","Món chính","(Có thêm thịt nướng) Special With Extra Grilled Meat / 특별식",50000,"50k"],
  ["Nem nướng","Topping thêm","Grilled Nem / 구운 넴",20000,"20k"],
  ["Thịt nướng","Topping thêm","Grilled Meat / 구운 고기",20000,"20k"],
  ["Nem NH phần Đặc Biệt","Món chính","(Có thêm thịt nướng) Special With Extra Grilled Meat / 특별식",50000,"50k"],
  ["Nem cuốn Ninh Hòa","Món chính","Baked Rolls / 구운 롤빵",10000,"10k"],
 ] as const
 const raw=entries.map(([name,category,description,price,priceText])=>({
  placeId:place,placeName:restaurant,name,category,description,price,priceText,
 }))
 const id=await add(restaurant,place)
 await save(id,place,'saved-ordered-mains',raw,[])
 const mainRows=[1,2,5,8,9]
 const ai=fakeAi({
  specialty:{name:'Bún thịt nướng',rows:[1],source_label:null,photo_title:null},
  menu_profile:{value:'varied',rows:mainRows,sections:['Món chính']},
  restaurant_type:unknownType,
  items:mainRows.slice(1).map(row=>item('dish',row,raw[row-1].name)),
 })
 expect(await ai.run()).toEqual({claimed:1,status:'succeeded'})
 expect(ai.call).toHaveBeenCalledTimes(1)
 const request=JSON.parse(String(ai.call.mock.calls[0][1]?.body))
 expect(request.instructions).toMatch(/plusieurs plats sans dominante, cherche un plat que la structure du menu met clairement en avant/)
 const packet=JSON.parse(request.input) as MenuPacket
 expect(packet.lines.filter(line=>line.section==='Món chính').map(line=>line.id)).toEqual(mainRows)
 expect(packet.lines.slice(0,2).map(line=>line.name)).toEqual(['Bún thịt nướng','Nem phần Ninh Hòa'])
 await asUser()
 expect(await read(id)).toMatchObject({specialty:{name:'Bún thịt nướng',status:'proposed',evidence:{rows:[1]}}})
 for(const term of ['bun thit nuong','Bún thịt nướng']){
  expect(await search(term)).toMatchObject([{establishmentId:id,kind:'specialty'}])
 }
 expect(await search('Nem phần Ninh Hòa')).toMatchObject([{establishmentId:id,kind:'menu'}])
})
