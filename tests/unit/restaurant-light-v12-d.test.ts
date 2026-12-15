// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { culinaryExclusionsD, projectLightV12D, specialtyD, interpretLightV12D, menuMatchesD, safeMenuTextD, type MenuPublicationD } from '../../supabase/functions/_shared/restaurant-light-v12-d.ts'
import { prepare, providerRequest, readSearch, results, validatedChoices, type RestaurantSource } from '../../supabase/functions/_shared/restaurant-light-v12.ts'
import { restaurantV12Handler } from '../../supabase/functions/_shared/restaurant-light-v12-api.ts'
import { readPublishedOutingD } from '../../supabase/functions/_shared/restaurant-light-v12-catalogue.ts'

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

  it('recognizes grilled prawns from the active menu without upgrading venue specialty',()=>{
    const venueA = venue('green','Green Home',['Prawns'],{dishSpecialty:'Pizza'})
    const venueB = venue('goen','Goen',['Prawns en sauce'],{dishSpecialty:'Sushi'})
    const source = projectLightV12D({restaurants:[a,venueA,venueB],dishTerms:[]},[
      offers('green',[['Prawns','GRILLED PRAWNS',null]]),
      offers('goen',[['Prawns en sauce','Grilled Prawns with Rich Bisque Sauc',null]]),
    ])
    const search = (wish:string) => prepare(source,readSearch({...request,wish}),now,'helpeat','menu_v14',{refined:true,specialtyD:true})
    expect(search('Tôm nướng').candidates.map(r=>r.card.id).sort()).toEqual(['a','goen','green'])
    expect(search('Nhà hàng có hải sản, yên tĩnh').candidates.map(r=>r.card.id).sort()).toEqual(['a','goen','green'])
    expect(search('Hải sản tươi').candidates.map(r=>r.card.id)).toEqual(['a'])
  })

  it('accepts controlled accentless shrimp recipes while requiring actual beef steak',()=>{
    const venueA = venue('green','Green Home',['TOM SU NUONG','Tom Yum'])
    const venueB = venue('goen','Goen',['Beef Ribeye Steak','Pork Tenderloin Steak','Salmon Steak'])
    const [grilled,steak] = projectLightV12D({restaurants:[venueA,venueB],dishTerms:[]},[]).restaurants
    expect(menuMatchesD(grilled,'vi',interpretLightV12D('Tom nuong')!)).toEqual([1])
    expect(menuMatchesD(steak,'vi',interpretLightV12D('Bò bít tết')!)).toEqual([1])
  })

  it('matches grilled shrimp across languages and keeps each crustacean and cooking method distinct',()=>{
    const labels = ['Tôm sú nướng bơ tỏi','Tôm thẻ nướng','Grilled shrimp','Grilled prawns','Tôm hùm nướng',
      'Tôm tít nướng','Grilled lobster','Grilled mantis shrimp','Tôm sú hấp','Fried prawns','Tôm hấp và gà nướng',
      'Prawn','Tôm Xiên Nướng','Potato with prawns and grilled chicken','Tôm hùm đất nướng']
    const [r] = projectLightV12D({restaurants:[venue('menu','Quán',labels)],dishTerms:[]},[]).restaurants
    const names = (wish:string)=>menuMatchesD(r,'vi',interpretLightV12D(wish)!).map(ref=>r.culinaryD.menu.vi[ref-1].label)
    const expected = [...labels.slice(0,4),'Tôm Xiên Nướng']
    expect(names('Tôm nướng')).toEqual(expected)
    expect(names('Grilled shrimp')).toEqual(expected)
    expect(names('Tôm hùm nướng')).toEqual(['Tôm hùm nướng','Grilled lobster'])
    expect(names('Tôm tít nướng')).toEqual(['Tôm tít nướng','Grilled mantis shrimp'])
  })

  it('rejects exact recipes when the bound active menu contradicts the species or preparation',()=>{
    const food = venue('proof','Quán',['Tôm sú nướng','Tôm thẻ nướng','Prawns au poivre','Phở bò','Pizza Pepperoni'])
    const [r] = projectLightV12D({restaurants:[food],dishTerms:[]},[offers('proof',[
      ['Tôm sú nướng','Tôm hùm nướng',null],['Tôm thẻ nướng','Tôm thẻ hấp',null],
      ['Prawns au poivre','Grilled prawns with pepper',null],['Phở bò','Phở gà',null],
      ['Pizza Pepperoni','Pepperoni Pasta',null],
    ])]).restaurants
    expect(menuMatchesD(r,'vi',interpretLightV12D('Tôm nướng')!)).toEqual([3])
    expect(menuMatchesD(r,'vi',interpretLightV12D('Phở bò')!)).toEqual([])
    expect(menuMatchesD(r,'vi',interpretLightV12D('Pepperoni')!)).toEqual([])
  })

  it('keeps verified uppercase menu labels while still masking contacts and actual personal titles',()=>{
    const names = ['TÔM SÚ NƯỚNG BƠ TỎI','TÔM SÚ NƯỚNG PHÔ MAI']
    const source = projectLightV12D({restaurants:[venue('pho-khoi','Tiệm Phở Khói',names)],dishTerms:[]},[
      offers('pho-khoi',names.map(name=>[name,name,null])),
    ])
    const p = prepare(source,readSearch({...request,wish:'Tôm nướng'}),now,'helpeat','menu_v14',{refined:true,specialtyD:true})
    const [candidate] = p.candidates
    expect(candidate.preferredDishes.map(ref=>candidate.input.menu[ref-1])).toEqual(names)
    expect(safeMenuTextD('TÔM SÚ NƯỚNG PHÔ MAI · M. Jean Dupont · chef@example.com · +84 901 123 456'))
      .toBe('TÔM SÚ NƯỚNG PHÔ MAI · M. [person redacted] · [contact redacted] · [contact redacted]')
  })

  it.each([
    ['Không hải sản, yên tĩnh','seafood',null,'yên tĩnh'],
    ['Restaurant calme sans fruits de mer','seafood',null,'restaurant calme'],
    ['Không ăn thịt bò','beef',null,''],
    ['Pizza sans viande','meat','dish','pizza'],
    ['Hải sản nhưng không ăn tôm','shrimp','specialist','hải sản'],
    ['Không muốn ăn pizza','pizza',null,''],
  ])('keeps positive and negative intent separate for %s',(wish,exclusion,kind,positive)=>{
    expect(culinaryExclusionsD(wish)).toEqual({exclusions:[exclusion],positive})
    expect(interpretLightV12D(wish)?.kind??null).toBe(kind)
    expect(prep(wish).dIntent?.kind??null).toBe(kind)
  })

  it('retires only conflicting dishes and never displays unverified options or an invented guarantee',()=>{
    const pizza = venue('p','Pizzeria', ['Pizza Pepperoni','Pizza Margherita','Pizza chay','Pizza sans viande'])
    const unknown = venue('u','Pizza Libera', ['Pizza Margherita'])
    const conflict = venue('x','Pizza Pepperoni', ['Pizza Pepperoni'])
    const source = projectLightV12D({restaurants:[pizza,unknown,conflict],dishTerms:[]},[])
    const p = prepare(source,readSearch({...request,locale:'fr',wish:'Pizza sans viande'}),now,'helpeat','menu_v14',{refined:true,specialtyD:true})
    expect(p.candidates.map(c=>c.card.id)).toEqual(['p','u'])
    const [candidate,incomplete] = p.candidates
    const labels = (refs:number[]) => refs.map(ref=>candidate.input.menu[ref-1])
    expect(labels(candidate.assessment!.compatible)).toEqual(['Pizza chay','Pizza sans viande'])
    expect(labels(candidate.assessment!.excluded)).toEqual(['Pizza Pepperoni'])
    expect(labels(candidate.assessment!.uncertain)).toEqual(['Pizza Margherita'])
    expect(incomplete.preferredDishes).toEqual([])
    const choices = p.candidates.map(c=>({id:c.id,group:c.group,reason:'Absence totale de viande garantie.',
      cautions:['Sans risque'],unmet:[],unknown:['Aucun doute'],dish_refs:c.input.menu.map((_,index)=>index+1)}))
    const output = results(p,validatedChoices({choices},p),'ai')
    expect(output.main.map(c=>c.suggestedDishes)).toEqual([['Pizza chay','Pizza sans viande'],[]])
    for(const card of output.main) {
      expect(card.unknown).toContain('Composition des plats à confirmer auprès du restaurant.')
      expect(JSON.stringify(card)).not.toMatch(/garantie|Sans risque|Aucun doute/)
    }
  })

  it('keeps recipes uncertain when the menu lacks ingredients or contains conflicting witnesses',()=>{
    const restaurant = venue('contradiction','Pizzeria',['Pizza maison','Pizza et salade végétarienne'])
    const publication = offers('contradiction',[
      ['Pizza maison','',null],['Pizza et salade végétarienne','Pizza au poulet et salade végétarienne',null],
    ])
    const source = projectLightV12D({restaurants:[restaurant],dishTerms:[]},[publication])
    const p = prepare(source,readSearch({...request,locale:'fr',wish:'Pizza sans viande'}),now,'helpeat','menu_v14',{refined:true,specialtyD:true})
    const [candidate] = p.candidates
    expect(candidate.preferredDishes).toEqual([])
    expect(candidate.assessment?.uncertain.map(i=>candidate.input.menu[i-1])).toEqual(['Pizza maison'])
    expect(candidate.assessment?.excluded.map(i=>candidate.input.menu[i-1])).toEqual(['Pizza et salade végétarienne'])
  })

  it('finds documented alternatives when pizza is excluded',()=>{
    const restaurant = venue('mixed-pizza','Table mixte',['Pizza Pepperoni','Phở gầu bò','Spécialité maison','+ Bière'])
    const source = projectLightV12D({restaurants:[restaurant],dishTerms:[]},[
      offers('mixed-pizza',[['+ Bière','Phở bò + Bière','PHỞ']]),
    ])
    const p = prepare(source,readSearch({...request,wish:'Không muốn ăn pizza'}),now,'helpeat','menu_v14',{refined:true,specialtyD:true})
    const [candidate] = p.candidates
    expect(candidate.preferredDishes.map(i=>candidate.input.menu[i-1])).toEqual(['Phở gầu bò'])
    expect(candidate.assessment?.excluded.map(i=>candidate.input.menu[i-1])).toEqual(['Pizza Pepperoni'])
    expect(candidate.assessment?.uncertain.map(i=>candidate.input.menu[i-1]).sort()).toEqual(['+ Bière','Spécialité maison'])
    expect(prep('Không hải sản, yên tĩnh').candidates.map(c=>c.card.id)).not.toContain('a')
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

  it('attributes documented freshness to the restaurant reviews and omits unsupported current claims',()=>{
    const p = prep('Hải sản tươi')
    const [c] = p.candidates
    c.input.report={positive:[{category:'quality',text:'Một khách khen tôm tươi.',reviews:1}],negative:[]}
    const choice = {id:c.id,group:c.group,reason:'Thực đơn đa dạng; hôm nay tôm chắc chắn tươi.',cautions:[],unknown:[],unmet:[],dish_refs:[2]}
    const card = results(p,validatedChoices({choices:[choice]},p),'ai').main[0]
    expect(card.reason).toContain('Trong các đánh giá đã được HOME Reviews phân tích có ghi: “Một khách khen tôm tươi.”')
    expect(card.reason).toContain('Thực đơn đa dạng.')
    expect(card.reason).not.toContain('chắc chắn')
    expect(card.unknown).toContain('Chưa xác nhận độ tươi tại thời điểm dùng bữa.')
  })

  it('shows the public freshness caveat without depending on the model or the review age',()=>{
    const p = prep('Hải sản tươi')
    const [candidate] = p.candidates
    candidate.input.report={analyzed_at:'2025-01-01',positive:[{category:'quality',text:'Một khách khen tôm tươi.',reviews:1}],negative:[]}
    const raw = {choices:[{id:candidate.id,group:candidate.group,reason:'Thực đơn đa dạng.',
      cautions:[],unknown:[],unmet:[],dish_refs:[2]}]}
    const choices = validatedChoices(raw,p)
    const [card] = results(p,choices,'cache',true).main
    expect(card.reason).toContain('Trong các đánh giá đã được HOME Reviews phân tích có ghi: “Một khách khen tôm tươi.”')
    expect(card.reason?.match(/Cần xác nhận độ tươi\./gu)).toHaveLength(1)
    expect(card.unknown).not.toContain('Cần xác nhận độ tươi.')
    candidate.input.report=undefined
    const [withoutSource] = results(p,choices,'cache',true).main
    expect(withoutSource.reason).toContain('Cần xác nhận độ tươi.')
    expect(withoutSource.reason).not.toContain('HOME Reviews')
  })

  it('rejects a bare shrimp label as a cooked preparation and does not suggest it as a specific seafood dish',()=>{
    const r = venue('bare','Quán Hải Sản',['Prawn','Tôm sú nướng'],{categoryLabels:[sea]})
    const [projectedVenue] = projectLightV12D({restaurants:[r],dishTerms:[]},[]).restaurants
    expect(menuMatchesD(projectedVenue,'vi',interpretLightV12D('Tôm nướng')!)).toEqual([2])
    expect(menuMatchesD(projectedVenue,'vi',interpretLightV12D('Hải sản tươi')!)).toEqual([2])
  })

  it('renders status and opening time distinctly and leaves missing schedules unverified',()=>{
    const hours = (start:number,end=1260,day=4)=>({timezone:'Asia/Ho_Chi_Minh',
      weekly:[{day,label:'',raw:'',status:'parsed' as const,intervals:[{start,end}]}]}) as RestaurantSource['hours']
    const source = projectLightV12D({restaurants:[
      venue('earlier','Nhà hàng chay A',['Pizza chay'],{hours:hours(930)}),
      venue('starts','Nhà hàng chay B',['Pizza chay'],{hours:hours(1140)}),
      venue('unknown','Nhà hàng chay C',['Pizza chay']),
    ],dishTerms:[]},[])
    const p=prepare(source,readSearch({...request,wish:'Nhà hàng chay'}),now,'helpeat','menu_v14',{refined:true,specialtyD:true})
    const choices=p.candidates.map(c=>({id:c.id,group:c.group,reason:'Quán có món chay, mở cửa lúc 19h.',cautions:[],unknown:[],unmet:[],dish_refs:[1]}))
    const cards=results(p,validatedChoices({choices},p),'ai').main
    expect(cards.find(c=>c.id==='earlier')?.reason).toContain('quán đang mở vào lúc 19:00')
    expect(cards.find(c=>c.id==='starts')?.reason).toContain('quán bắt đầu mở cửa lúc 19:00')
    expect(cards.find(c=>c.id==='unknown')?.reason).toContain('Cần xác nhận giờ mở cửa vào lúc 19:00')
  })

  it('leaves non-culinary provider requests and ranking byte-identical and isolates the cache',async()=>{
    const c = prep('',false)
    const d = prep('',true)
    expect(providerRequest(d,'terra','compact_v1')).toEqual(providerRequest(c,'terra','compact_v1'))
    const hashes:string[] = []
    const routes = (testSpecialtyD:boolean,publicHelpeat:boolean,publicSpecialtyD=false) => restaurantV12Handler({
      channel:'test',testCatalogueV14:true,testSpecialtyD,publicHelpeat,publicSpecialtyD,now:()=>now,
      authorize:async()=>({user:'test',scope:'test',organization:null}),catalogue:async()=>projected,
      providerKey:()=> 'fixture',reserve:async(_user,hash)=>{hashes.push(hash);return {state:'pending'}},finish:async()=>{},
      http:async()=>{throw Error('No provider call expected')},
    })
    const send = () => new Request('https://isolated.example.test',{method:'OPTIONS'})
    expect((await routes(true,false)(send())).headers.get('X-Helpeat-Cache-Version')).toBe('compact_v1:menu-v14-d-3')
    expect((await routes(true,true)(send())).headers.get('X-Helpeat-Cache-Version')).toBe('compact_v1:menu-v14-c-3')
    expect((await routes(false,true,true)(send())).headers.get('X-Helpeat-Cache-Version')).toBe('compact_v1:menu-v14-d-3')
    expect((await routes(false,false,true)(send())).headers.get('X-Helpeat-Cache-Version')).toBe('compact_v1:menu-v14-c-3')
    for (const enabled of [false,true]) await routes(enabled,false)(new Request('https://isolated.example.test',{
      method:'POST',body:JSON.stringify({...request,wish:''}),
    }))
    expect(new Set(hashes).size).toBe(2)
  })

  it('publishes D only on a miss, then reuses the same projection with the fresh common data',async()=>{
    let culinary:unknown=null
    const timings: {d_publication_hit?:boolean}[]=[]
    const calls:string[]=[]
    let catalogue={restaurants:[venue('green','Green Home',['Prawns'])],dishTerms:[]}
    const service = async (url:URL|string|Request,init?:RequestInit) => {
      const route=new URL(String(url)).pathname.split('/').at(-1)!
      calls.push(route)
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer fixture')
      const body=JSON.parse(String(init?.body))
      if (route==='helpeat_outing_d_publish') {
        culinary=body.p_culinary
        expect(body.p_basis).toBe('a'.repeat(32))
        return Response.json(true)
      }
      expect(body).toEqual({p_language:'vi',p_algorithm:'menu-v14-d-3'})
      return Response.json({catalogue,source:'projected',revision:6,sql_ms:3,basis:'a'.repeat(32),
        observed_at:'2026-12-11T03:00:00Z',culinary,evidence:culinary?null:[offers('green',[['Prawns','GRILLED PRAWNS',null]])]})
    }
    const read=()=>readPublishedOutingD('https://db.example.test','fixture','vi',note=>timings.push(note),service)
    const cold=await read()
    catalogue={...catalogue,restaurants:[{...catalogue.restaurants[0],homeScore:4.75}]}
    const warm=await read()
    expect(warm.restaurants[0].homeScore).toBe(4.75)
    expect(warm.restaurants[0].culinaryD).toEqual(cold.restaurants[0].culinaryD)
    expect(calls).toEqual(['helpeat_outing_d_catalog','helpeat_outing_d_publish','helpeat_outing_d_catalog'])
    expect(timings.map(t=>t.d_publication_hit)).toEqual([false,true])
    const search=prepare(warm,readSearch({...request,wish:'Tôm nướng'}),now,'helpeat','menu_v14',{refined:true,specialtyD:true})
    expect(search.candidates[0].preferredDishes).toEqual([1])
    expect(providerRequest(search).input).not.toContain('GRILLED PRAWNS')
  })

  it('retries a catalogue statement timeout once before using the current catalogue',async()=>{
    const calls: string[]=[]
    const readings: {retry_count?:number}[]=[]
    const catalogue=projectLightV12D({restaurants:[venue('green','Green Home',['Prawns'])],dishTerms:[]},[])
    const {culinaryD,...restaurant}=catalogue.restaurants[0]
    const service: typeof fetch=async(url)=>{
      calls.push(new URL(String(url)).pathname)
      if (calls.length===1) return Response.json({
        code:'57014',message:'canceling statement due to statement timeout',
      },{status:500})
      return Response.json({catalogue:{restaurants:[restaurant],dishTerms:[]},source:'projected',revision:6,
        sql_ms:3,basis:'a'.repeat(32),observed_at:'2026-12-11T03:00:00Z',culinary:{green:culinaryD}})
    }
    await expect(readPublishedOutingD('https://db.example.test','fixture','vi',read=>readings.push(read),service))
      .resolves.toEqual(catalogue)
    expect(readings).toMatchObject([{retry_count:1}])
    expect(calls).toEqual(['/rest/v1/rpc/helpeat_outing_d_catalog','/rest/v1/rpc/helpeat_outing_d_catalog'])
  })

  it.each([
    ['57014','canceling statement due to statement timeout',2],
    ['57014','canceling statement due to user request',1],
    ['42501','permission denied',1],
  ])('limits repeated catalogue failures for %s %s',async(code,message,count)=>{
    let calls=0
    await expect(readPublishedOutingD('https://db.example.test','fixture','vi',undefined,async()=>{
      calls++
      return Response.json({code,message},{status:500})
    })).rejects.toThrow('UNAVAILABLE')
    expect(calls).toBe(count)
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
