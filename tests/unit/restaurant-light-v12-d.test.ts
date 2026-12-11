// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { projectLightV12D, specialtyD, interpretLightV12D, menuMatchesD, type MenuPublicationD } from '../../supabase/functions/_shared/restaurant-light-v12-d.ts'
import { prepare, providerRequest, readSearch, results, validatedChoices, type RestaurantSource } from '../../supabase/functions/_shared/restaurant-light-v12.ts'
import { restaurantV12Handler } from '../../supabase/functions/_shared/restaurant-light-v12-api.ts'

const now = new Date('2026-12-10T09:00:00Z')
const request = {client:'helpeat',party:2,locale:'vi',mode:'zone',zone:'Nha Trang',moment:'dinner'}
const venue = (id:string,name:string,menu:string[],rest:Partial<RestaurantSource> = {}):RestaurantSource => ({
  id,name,zones:['Nha Trang'],menuCleanupPilot:{vi:menu,fr:menu},...rest,
})
const sea = 'Nhà hàng hải sản'
const veg = 'Nhà hàng chay'
const a = venue('a','Nhà hàng hải sản Minh', ['Tôm hấp','Tôm sú nướng','Kem vani'],{categoryLabels:[sea]})
const b = venue('b','Quán Gọn',['Tôm nướng muối ớt','Sữa chua','Cá rô'],{homeScore:5,homeReviewCount:10})
const c = venue('c','Bánh Canh Ghẹ Cô Ba',['Bánh canh ghẹ','Hàu nướng'],{categoryLabels:[sea],dishSpecialty:'Bánh canh ghẹ'})
const closed = venue('closed','Hải Sản Cảng',['Tôm nướng'],{hours:{timezone:'Asia/Ho_Chi_Minh',
  ...{temporarily_closed:true,permanently_closed:false,weekly:[]}}})
const far = venue('far','Hải Sản Xa',['Tôm nướng'],{zones:['Hà Nội']})
const mixed = venue('mixed','Quán Ấn Độ',['Paneer Butter Masala','Butter Chicken','Hamburger chay','Com chay','Đĩa cơm cháy'])
const vegan = venue('plant','Nhà hàng chay Sen',['Gỏi cuốn chay'],{categoryLabels:[veg]})
const pizzeria = venue('pizza','The Home Pizza',['Pepperoni','Margherita','Pasta Carbonara'])
const pinsa = venue('pinsa','Pinsa De Roma',['Pinsa Margherita'],{dishSpecialty:'Pinsa',categoryLabels:['Nhà hàng pizza']})
const smokey = venue('bbq','Smoky Pit Texas BBQ',['Beef Steak','Smoked Pork Ribs'],{
  categoryLabels:['Nhà hàng món nướng','Nhà hàng bít tết'],
})
const dual = venue('dual',"MaXi’s",['Pizza Pepperoni','Ribeye Steak'],{categoryLabels:['Nhà hàng pizza','Nhà hàng bít tết']})
const pho = venue('pho','Phở Hát Giang',['Phở'],{categoryLabels:['Nhà hàng phở'],dishSpecialty:'Phở'})
const variant = venue('variant','Tiệm Phở', ['Phở bắp bò','Phở gầu bò','Phở gà'])
const offers = (establishmentId:string,labels:[string,string,string|null][]):MenuPublicationD => ({
  establishmentId,publicationId:'publication-'+establishmentId,
  offers:labels.map(([name,original,category],i)=>({dishId:establishmentId+i,display:{vi:name,fr:name},
    originals:[{row:i+1,name:original,category}]})),
})
const base = {restaurants:[a,b,c,closed,far,mixed,vegan,pizzeria,pinsa,smokey,dual,pho,variant],dishTerms:[]}
const projected = projectLightV12D(base,[offers('mixed',[
  ['Paneer Butter Masala','F1. Paneer Butter Masala','VEG CURRIES'],
  ['Butter Chicken','Butter Chicken','VEG CURRIES'],
]),offers('pizza',[['Pepperoni','Pepperoni Pizza',null]])])
const find = (id:string) => projected.restaurants.find(r=>r.id===id)!
const prep = (wish:string,D=true,locale='vi') => prepare(projected,readSearch({...request,wish,locale}),now,'helpeat','menu_v14',{refined:true,specialtyD:D})

describe('Light V12 D isolated projection and search',()=>{
  it.each([
    ['Hải sản tươi','specialist','seafood'],['Hai san tuoi','specialist','seafood'],
    ['Nhà hàng hải sản','specialist','seafood'],['Restaurant de fruits de mer','specialist','seafood'],
    ['Tôm nướng','dish','seafood'],['Crevettes grillées','dish','seafood'],
    ['Steakhouse','specialist','steak'],['Bò bít tết','dish','steak'],['Steak de bœuf','dish','steak'],
    ['Nhà hàng chay','specialist','vegetarian'],['Restaurant végétarien','specialist','vegetarian'],
    ['Món chay','dish','vegetarian'],['Plats végétariens','dish','vegetarian'],
    ['Restaurant de phở','specialist','pho'],['Phở bò','dish','pho'],
  ])('separates specialist and menu intent for %s',(wish,kind,family)=>{
    expect(interpretLightV12D(wish)).toMatchObject({kind,family})
  })

  it('only sends eligible seafood specialists and retains availability at ordinary venues',()=>{
    expect(prep('Hải sản tươi').candidates.map(x=>x.card.id)).toEqual(['a'])
    expect(prep('Hải sản tươi').altCount).toBe(0)
    expect(prep('Tôm nướng').candidates.map(x=>x.card.id)).toEqual(['b','a'])
    expect(prep('Crevettes grillées',true,'fr').candidates.map(x=>x.card.id)).toEqual(['b','a'])
    expect(specialtyD(find('c'),'seafood')).toMatchObject({state:'uncertain',proofs:expect.arrayContaining([
      {source:'google_category',label:sea},{source:'conflict',label:'Bánh canh ghẹ'},
    ])})
  })

  it('uses independent specialty evidence and keeps a one-dish specialist',()=>{
    expect(specialtyD(find('dual'),'steak').state).toBe('confirmed')
    expect(specialtyD(find('dual'),'pizza').state).toBe('confirmed')
    expect(specialtyD(find('bbq'),'barbecue').state).toBe('confirmed')
    expect(specialtyD(find('bbq'),'steak').state).toBe('uncertain')
    expect(specialtyD(find('pinsa'),'pinsa').state).toBe('confirmed')
    expect(specialtyD(find('pinsa'),'pizza').state).toBe('uncertain')
    expect(specialtyD(find('pho'),'pho').state).toBe('confirmed')
    expect(prep('Phở bò').candidates.map(c=>[c.card.id,c.preferredDishes])).toEqual([['variant',[1,2]]])
    expect(prep('Nhà hàng chay').candidates.map(c=>c.card.id)).toEqual(['plant'])
    const diner = prep('Món chay').candidates.find(c=>c.card.id==='mixed')!
    expect(diner.preferredDishes.map(ref=>diner.input.menu[ref-1])).toEqual(['Paneer Butter Masala','Hamburger chay'])
    expect(specialtyD(find('mixed'),'vegetarian').state).toBe('not_demonstrated')
  })

  it('uses original evidence only for the same venue and a uniquely bound dish',()=>{
    const title = 'Pepperoni'
    const other = venue('other','Autre table',[title])
    const evidence = offers('pizza',[[title,'Pepperoni Pizza',null]])
    const candidate = projectLightV12D({restaurants:[pizzeria,other],dishTerms:[]},[evidence])
    const intent = interpretLightV12D(title)!
    expect(menuMatchesD(candidate.restaurants[0],'vi',intent)).toEqual([1])
    expect(menuMatchesD(candidate.restaurants[1],'vi',intent)).toEqual([])
    const shadow = {...evidence.offers[0],dishId:'another',originals:[{row:2,name:'Charcuterie Pepperoni',category:null}]}
    const ambiguous = projectLightV12D({restaurants:[pizzeria],dishTerms:[]},[{...evidence,offers:[...evidence.offers,shadow]}])
    expect(menuMatchesD(ambiguous.restaurants[0],'vi',intent)).toEqual([])
    const distinct = projectLightV12D({restaurants:[pizzeria],dishTerms:[]},[evidence,{...evidence,publicationId:'previous'}])
    expect(menuMatchesD(distinct.restaurants[0],'vi',intent)).toEqual([])
  })

  it('retains documented menu sections and does not promote a single recipe of a mixed base offer',()=>{
    const food = venue('file','Table',['Bánh mì','Margherita','La Côte de Boeuf à l’os','Phở Steak + Đuôi','Teriyaki Seabass'])
    const publication = offers('file',[
      ['Bánh mì','Đậu hủ kho thơm (Thuần chay)',null],['Margherita','MARGHERITA','CLASSIC PIZZA'],
      ['Phở Steak + Đuôi','21.Phở Steak + Đuôi',null],
    ])
    publication.offers[0].originals.push({row:4,name:'Gà nướng phô mai',category:null})
    const [r] = projectLightV12D({restaurants:[food],dishTerms:[]},[publication]).restaurants
    expect(menuMatchesD(r,'vi',interpretLightV12D('Món chay')!)).toEqual([])
    expect(menuMatchesD(r,'vi',interpretLightV12D('Pizza')!)).toEqual([2])
    expect(menuMatchesD(r,'vi',interpretLightV12D('Bò bít tết')!)).toEqual([3])
    expect(menuMatchesD(r,'vi',interpretLightV12D('Món Nhật')!)).toEqual([5])
  })

  it('filters invalid, unrelated and duplicate model dishes without adding a substitute',()=>{
    const prepared = prep('Hải sản tươi')
    const [r] = prepared.candidates
    const choice = {id:r.id,group:r.group,reason:'Hải sản luôn tươi.',cautions:[],unknown:[],unmet:[]}
    const parse = (dish_refs:unknown[]) => validatedChoices({choices:[{...choice,dish_refs}]},prepared)
    expect(parse([3,2,2,99,0,'1'])?.[0].dish_refs).toEqual([2])
    expect(results(prepared,parse([3]),'ai').main[0]).toMatchObject({suggestedDishes:[],
      reason:'Quán được xác định là chuyên về hải sản.'})
    expect(results(prepared,parse([2,3]),'ai').main[0].suggestedDishes).toEqual(['Tôm sú nướng'])
  })

  it('leaves non-culinary provider requests and ranking byte-identical and isolates the cache',async()=>{
    const c = prep('',false)
    const d = prep('',true)
    expect(providerRequest(d,'terra','compact_v1')).toEqual(providerRequest(c,'terra','compact_v1'))
    const hashes:string[] = []
    const routes = (testSpecialtyD:boolean,publicHelpeat:boolean) => restaurantV12Handler({
      channel:'test',testCatalogueV14:true,testSpecialtyD,publicHelpeat,now:()=>now,
      authorize:async()=>({user:'test',scope:'test',organization:null}),catalogue:async()=>projected,
      providerKey:()=> 'fixture',reserve:async(_user,hash)=>{hashes.push(hash);return {state:'pending'}},finish:async()=>{},
      http:async()=>{throw Error('No provider call expected')},
    })
    const send = () => new Request('https://isolated.example.test',{method:'OPTIONS'})
    expect((await routes(true,false)(send())).headers.get('X-Helpeat-Cache-Version')).toBe('compact_v1:menu-v14-d-1')
    expect((await routes(true,true)(send())).headers.get('X-Helpeat-Cache-Version')).toBe('compact_v1:menu-v14-c-3')
    for (const enabled of [false,true]) await routes(enabled,false)(new Request('https://isolated.example.test',{
      method:'POST',body:JSON.stringify({...request,wish:''}),
    }))
    expect(new Set(hashes).size).toBe(2)
  })

  it('only captures original rows belonging to the active published dish and skips active cleanup overlays',async()=>{
    const db = new PGlite()
    try {
      await db.exec(`
        create schema private;
        create table public.establishments(id text,place_id text,active bool);
        insert into public.establishments values('e1','p1',true),('e2','p2',true),('e3','p3',true),('e4','p4',false);
        create function private.dish_scope(id text) returns text language sql immutable as $$select 'scope-'||id$$;
        create table private.menu_dish_ai_targets(establishment_id text, scope text, published_id text, published_source_run text);
        insert into private.menu_dish_ai_targets values
          ('e1','scope-e1','pub-1','source-1'),('e2','scope-e1','pub-1','source-1'),
          ('e3','scope-e3','pub-3','source-3'),('e4','scope-e4','pub-4','source-4');
        create table private.menu_dish_ai_runs(id text,place_id text,status text,contract text);
        insert into private.menu_dish_ai_runs values('pub-1','p1','succeeded','menu-dish-ai-v14'),
          ('pub-3','p3','succeeded','menu-dish-ai-v14'),('pub-4','p4','succeeded','menu-dish-ai-v14');
        create table private.helpeat_menu_cleanup_batches(id int,active bool);
        insert into private.helpeat_menu_cleanup_batches values(1,true);
        create function private.helpeat_menu_cleanup_ready(int) returns table(establishment_id text,outing_menu jsonb)
          language sql stable as $$select 'e3'::text,'{"vi":["Other"]}'::jsonb$$;
        create function private.menu_v14_published_offers(text) returns table(dish_id text,offer jsonb)
          language sql stable as $$select 'dish-1'::text,'{"display":{"vi":"Pepperoni"},"rows":[1,2,3,4,5]}'::jsonb$$;
        create table private.dish_menu_evidence(scope text,run_id text,dish_id text,source_row int,decision text,original jsonb);
        insert into private.dish_menu_evidence values
          ('scope-e1','source-1','dish-1',1,'associated','{"name":"Pepperoni Pizza","category":"PIZZAS"}'),
          ('scope-e1','old-source','dish-1',2,'associated','{"name":"Expired"}'),
          ('scope-e2','source-1','dish-1',3,'associated','{"name":"Another establishment"}'),
          ('scope-e1','source-1','dish-2',4,'associated','{"name":"Another dish"}'),
          ('scope-e1','source-1','dish-1',5,'ignored','{"name":"Rejected"}'),
          ('scope-e1','source-1','dish-1',6,'associated','{"name":"Not in this offer"}');
        create function public.helpeat_outing_catalog_timed(text) returns table(source text,revision bigint,catalogue jsonb)
          language sql stable as $$select 'projected',1::bigint,'{"restaurants":[],"dishTerms":[]}'::jsonb$$;
      `)
      const sql = readFileSync('scripts/sql/light-v12-d-source-evidence.sql','utf8')
      const output = await db.exec(sql)
      const row = output.flatMap(result=>result.rows)[0]
      expect(row).toMatchObject({read_only:'on',catalogue_source:'projected',evidence:[{
        establishmentId:'e1',publicationId:'pub-1',offers:[{dishId:'dish-1',originals:[
          {row:1,name:'Pepperoni Pizza',category:'PIZZAS'},
        ]}],
      }]})
    } finally { await db.close() }
  },15000)
})
