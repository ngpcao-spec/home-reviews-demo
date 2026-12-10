import { describe, expect, it } from 'vitest'
import { placeProfile } from '../../supabase/functions/_shared/google-place-profile.ts'
import { restaurantV12Handler } from '../../supabase/functions/_shared/restaurant-light-v12-api.ts'
import { prepare, providerRequest, readSearch, results, validatedChoices, visitTime, type Catalogue, type RestaurantSource } from '../../supabase/functions/_shared/restaurant-light-v12.ts'
import { readMeasuredOutingCatalogue } from '../../supabase/functions/_shared/restaurant-light-v12-catalogue.ts'
import { cleanMenuLabel } from '../../supabase/functions/_shared/restaurant-light-v12-v14-menu.ts'
import { mergeCautions, relatedMenuLabels, relevantCautions } from '../../supabase/functions/_shared/restaurant-light-v12-v14-refined.ts'

const now = new Date('2026-12-10T09:00:00.000Z')
const request = { wish:'Hải sản',party:2,locale:'vi',mode:'zone',zone:'Nha Trang',moment:'dinner' }
const venue = (name: string, options: Partial<RestaurantSource> = {}): RestaurantSource => ({
  id:name, name, zones:['Nha Trang'], ...options,
})
const terms = (...names: string[]) => names.map(name=>({name}))
const sheet = (restaurants:RestaurantSource[]):Catalogue=>({restaurants,dishTerms:[]})
const configure = (restaurants: RestaurantSource[], query = request) =>
  prepare(sheet(restaurants),readSearch(query),now,'helpeat','menu_v14')

describe('Light V12 on the V14 Helpeat test channel',()=>{
  it('requires unambiguous culinary evidence with and without Vietnamese tones',()=>{
    const catalogue = {
      restaurants:[
        venue('Category',{categoryLabels:['Nhà hàng hải sản']}),
        venue('Specialty',{dishSpecialty:'Hàu nướng'}),
        venue('Seafood',{menu:terms('Sứa','Hàu','Cá')}),
        venue('Market',{menu:terms('Sữa','Hấu','Cà')}),
        venue('Vegetarian',{menu:terms('Cơm chay')}),
        venue('Crispy rice',{menu:terms('Cơm cháy','Phô mai chảy','Đĩa com chay')}),
      ],
      dishTerms:[...terms('Sứa','Sữa','Hàu','Hấu','Cá','Cà','Cơm cháy','Cơm chay'),
        {name:'Hàu',aliases:['Hấu']}],
    }
    const query = (wish:string) => prepare(catalogue,readSearch({...request,wish}),now,'helpeat','menu_v14',{refined:true})
    const direct = (wish:string) => query(wish).foodMatches?.map(c=>c.name)
    expect(direct('Hải sản tươi')).toEqual(['Category','Specialty','Seafood'])
    expect(direct('hai san tuoi')).toEqual(direct('Hải sản tươi'))
    expect(direct('Món chay')).toEqual(['Vegetarian'])
    expect(direct('mon chay')).toEqual(['Vegetarian'])
    expect(direct('Su\u031B\u0301a')).toEqual(direct('Sứa'))
    expect(direct('Sứa')).toEqual(['Seafood'])
    expect(direct('Sữa')).toEqual(['Market'])
    expect(direct('Hấu')).toEqual(['Market'])
    expect(direct('Cá')).toEqual(['Seafood'])
    expect(direct('Cà')).toEqual(['Market'])
    for (const wish of ['sua','hau','ca','chay','com chay']) expect(direct(wish)).toEqual([])
    const menus = query('Hải sản tươi').candidates.find(c=>c.card.name==='Seafood')?.input.menu
    expect(menus).toEqual(['Sứa','Hàu','Cá'])
    expect(relatedMenuLabels(['seafood'],['Cà nướng','Cá nướng','Cá mú hấp','Cá nướngmặn'],true))
      .toEqual(['Cá nướng','Cá mú hấp'])
  })

  it('uses exactly the fixed Vietnam minute and preserves legacy requests',()=>{
    const at = new Date('2026-12-10T15:23:55Z')
    const nextDay = { ...request, moment:'breakfast', visitDateTime:'2026-12-11T07:00' }
    expect(visitTime(readSearch(nextDay,true),at)).toEqual({
      display:'2026-12-11T07:00',instant:'2026-12-11T00:00:00.000Z',context:'2026-12-11T07:00',
    })
    expect(visitTime(readSearch({...request,moment:'next'}),at).display).toBe('2026-12-11T07:00')
    const current = {...request,moment:'now',visitDateTime:'2026-12-10T22:23'}
    expect(visitTime(readSearch(current,true),at).instant).toBe('2026-12-10T15:23:00.000Z')
    const more = {...current,seen:['aaaaaaaa-0000-4000-8000-000000000001']}
    expect(visitTime(readSearch(more,true),new Date('2026-12-10T15:30:00Z')).display).toBe(current.visitDateTime)
    for (const visitDateTime of ['2026-12-11T07:01','2026-02-30T07:00','2026-12-11T07:00:00','2026-12-11T07:00Z']) {
      expect(()=>visitTime(readSearch({...nextDay,visitDateTime},true),at)).toThrow('invalidOutingTime')
    }
    expect(()=>visitTime(readSearch({...current,visitDateTime:'2026-12-10T22:24'},true),at)).toThrow('invalidOutingTime')
  })

  it('measures the catalogue body, then records scoped cache timings without GPS or the free text',async()=>{
    const catalogue: Catalogue = { ...sheet([venue('Menu',{
      point:{latitude:12.245,longitude:109.19},categoryLabels:['Nhà hàng hải sản'],menu:terms('Hàu nướng'),
    })]) }
    const audit: Record<string,unknown>[] = []
    const timing: Record<string,unknown>[] = []
    const responseBody = JSON.stringify({catalogue,revision:6,source:'projected',sql_ms:12.5})
    const handler = restaurantV12Handler({
      publicHelpeat:true,now:()=>now,model:'terra',
      authorize:async()=>({user:'fixture',scope:'helpeat:fixture',organization:null}),
      catalogue:(_org,locale,record)=>readMeasuredOutingCatalogue('https://db.example.test','fake-key',locale,record,async (
        url,init,
      )=>{
        expect(String(url)).toBe('https://db.example.test/rest/v1/rpc/helpeat_outing_catalog_timed')
        expect(JSON.parse(String(init?.body))).toEqual({p_language:'vi'})
        return new Response(responseBody)
      }),
      reserve:async()=>({state:'ok',result:{choices:[{
        id:'r1',group:'main',reason:'Réponse archivée.',cautions:[],unknown:[],unmet:[],dish_refs:[1],
      }]}}),
      finish:async()=>{throw Error('Cache hit must not write a new result')},
      providerKey:()=> 'offline-stub',http:async()=>{throw Error('Cache hit must not call provider')},
      recordSearch:async(_user,data)=>{audit.push(data)},recordTiming:data=>{timing.push(data)},
    })
    const response = await handler(new Request('https://helpeat.example.test',{method:'POST',body:JSON.stringify({
      client:'helpeat',...request,mode:'gps',origin:{latitude:12.2448,longitude:109.1912},
      wish:'Hải sản, confidential fixture',visitDateTime:'2026-12-10T19:00',
    })}))
    expect(response.status).toBe(200)
    expect((await response.json()).source).toBe('cache')
    const [event] = timing
    expect(event).toMatchObject({trace_id:audit[0].trace_id,visit_datetime:'2026-12-10T19:00',cache_hit:true,
      candidate_count:1,audit_stored:true,usage:{input_tokens:0,output_tokens:0,reasoning_tokens:0,estimated_usd:0},
      catalogue_read:{source:'projected',revision:6,sql_ms:12.5,bytes:new TextEncoder().encode(responseBody).length,
        rpc_ms:expect.any(Number),transfer_ms:expect.any(Number)},
      stages:{auth_ms:expect.any(Number),preselection_ms:expect.any(Number),prompt_ms:expect.any(Number),cache_ms:expect.any(Number)},
      total_ms:expect.any(Number),audit_write_ms:expect.any(Number)})
    expect(JSON.stringify([audit,timing])).not.toMatch(/latitude|longitude|12\.2448|109\.1912|confidential fixture/)
  })
  it('orders category, specialty and menu evidence before scores and retains complementary candidates',()=>{
    const closed = placeProfile([{cid:'1',language:'vi',scrapedAt:now.toISOString(),countryCode:'VN',reviews:[],
      openingHours:[{day:'Thursday',hours:'Closed'}]}],
    {google_id:'1',place_id:null,google_maps_url:'https://www.google.com/maps?cid=1',language:'vi'},+now).hours
    const p = configure([
      venue('Menu',{menu:terms('Tôm sốt bơ tỏi'),homeScore:5,homeReviewCount:100}),
      venue('Specialty',{dishSpecialty:'Cua xanh',homeScore:4.8,homeReviewCount:20}),
      venue('Category',{categoryLabels:['Nhà hàng hải sản'],homeScore:3.5,homeReviewCount:10}),
      venue('Seafood in the name only',{menu:terms('Riz sauté')}),
      venue('Illustration végétarienne',{menu:terms('Hải sản chay')}),
      venue('Other city',{zones:['Hà Nội'],categoryLabels:['Nhà hàng hải sản']}),
      venue('Closed',{categoryLabels:['Nhà hàng hải sản'],hours:closed}),
    ])
    expect(p.candidates.map(c=>[c.card.name,c.foodTier,c.group])).toEqual([
      ['Category','category','main'],['Specialty','specialty','main'],['Menu','menu','main'],
      ['Illustration végétarienne',null,'alternative'],['Seafood in the name only',null,'alternative'],
    ])
    expect(p.foodEvidence).toEqual({category:['Category'],specialty:['Specialty'],menu:['Menu']})
    expect(p.candidates[0].input.review_rating).toEqual({ average:3.5,scale_max:5,review_count:10 })
  })

  it('keeps a specific dish above wider culinary categories and preserves mandatory wishes',()=>{
    const p = configure([
      venue('Generic pizzeria',{categoryLabels:['Nhà hàng pizza'],features:{quiet:true},menu:terms('Pizza margherita')}),
      venue('Documented dish',{menuCleanupPilot:{vi:['Pizza hải sản'],fr:['Pizza fruits de mer']},features:{quiet:true}}),
      venue('Unknown quiet',{menu:terms('Pizza hải sản')}),
      venue('Known noisy',{menu:terms('Pizza hải sản'),features:{quiet:false}}),
    ],{...request,wish:'Pizza hải sản, bắt buộc yên tĩnh'})
    expect(p.candidates.map(c=>[c.card.name,c.group,c.foodTier])).toEqual([
      ['Documented dish','main','menu'],['Generic pizzeria','alternative',null],
    ])
  })

  it('can document a vegetarian option from a published dish and leaves unknown options unconfirmed',()=>{
    const p = configure([
      venue('Confirmed',{menu:terms('Phở chay')}),
      venue('Unknown',{menu:terms('Rau xào')}),
      venue('Menu heading',{menu:terms('Món chay')}),
    ],{...request,wish:'Bắt buộc món chay'})
    expect(p.candidates.map(c=>[c.card.name,c.input.matched_wishes])).toEqual([
      ['Confirmed',['món chay']],
    ])
  })

  it('uses the single published language, deduplicates commercial variants and keeps culinary alternatives',()=>{
    const p = configure([venue('Menu',{menuCleanupPilot:{
      vi:['B1. Tôm sốt bơ tỏi (250g)','Tôm sốt bơ tỏi (Size L)','Tôm sốt tiêu đen 200gr',
        '2 NGƯỜI - 399K','Phở bò / phở gà','Gỏi tôm / EN: Shrimp salad','4 Cheeses Pizza with Honey'],
      fr:['Crevettes au beurre à l’ail'],
    },menu:terms('Ancienne carte')})])
    expect(p.candidates[0].input.menu).toEqual([
      'Tôm sốt bơ tỏi','Tôm sốt tiêu đen','Phở bò / phở gà','Gỏi tôm','4 Cheeses Pizza with Honey',
    ])
    expect(cleanMenuLabel('Đầu Thăn Nội Bò Angus 300gr với Tôm Hùm 400gr')).toBe('Đầu Thăn Nội Bò Angus với Tôm Hùm')
    expect(cleanMenuLabel('Bít Tết Lõi Vai Bò Mỹ 140gr/220gr')).toBe('Bít Tết Lõi Vai Bò Mỹ')
    expect(cleanMenuLabel('Bún bò đặc biệt')).toBe('Bún bò đặc biệt')
    expect(cleanMenuLabel('Bò nướng (120g sốt tiêu)')).toBe('Bò nướng (sốt tiêu)')
  })

  it('limits the restaurant shortlist while preserving all documented dishes and a 7 + 3 allocation',()=>{
    const menu = Array.from({length:145},(_,i)=>({name:'Pizza préparation '+i}))
    const p = configure([
      ...Array.from({length:18},(_,i)=>venue('Pizza '+i,{categoryLabels:['Nhà hàng pizza'],menu})),
      ...Array.from({length:12},(_,i)=>venue('Other '+i)),
    ],{...request,wish:'Pizza'})
    expect(p.candidates).toHaveLength(20)
    expect([p.mainCount,p.altCount]).toEqual([7,3])
    expect(p.candidates.find(c=>c.group==='main')?.input.menu).toHaveLength(145)
  })

  it('keeps the allocation and adds only comparably evidenced restaurants in the adaptive shortlist',()=>{
    const restaurants = [
      ...Array.from({length:10},(_,i)=>venue('Pizza category '+i,{categoryLabels:['Nhà hàng pizza'],
        menu:terms('Pizza hải sản','Pizza phô mai')})),
      ...Array.from({length:6},(_,i)=>venue('Pizza menu '+i,{menu:terms('Pizza nấm')})),
      ...Array.from({length:6},(_,i)=>venue('Other '+i)),
    ]
    const search = readSearch({...request,wish:'Pizza'})
    const a = prepare(sheet(restaurants),search,now,'helpeat','menu_v14')
    const b = prepare(sheet(restaurants),search,now,'helpeat','menu_v14',{adaptive:true,verifyCulinaryEvidence:true})
    expect(a.candidates).toHaveLength(20)
    expect(b.candidates).toHaveLength(13)
    expect([b.mainCount,b.altCount]).toEqual([7,3])
    expect(b.candidates.filter(c=>c.group==='main').every(c=>c.foodTier==='category')).toBe(true)
    expect(b.candidates.find(c=>c.group==='main')?.input.menu).toEqual(['Pizza hải sản','Pizza phô mai'])
    const generic = prepare(sheet(restaurants),readSearch({...request,wish:''}),now,'helpeat','menu_v14',{adaptive:true})
    expect(generic.candidates).toHaveLength(10)
  })

  it('does not treat noodles, sandwiches, burgers, fish or a section heading as documented beef steak',()=>{
    const p = prepare(sheet([
      venue('Noodles',{menu:terms('Phở Steak + Đuôi')}),
      venue('Sandwiches',{menu:terms('Steak & Cheese Mozzarella')}),
      venue('Burgers',{menu:terms('Hamburger Steak')}),
      venue('Fish',{menu:terms('Bít tết cá ngừ sốt bơ','Salmon Tataki Steak')}),
      venue('Heading',{menu:terms('STEAK | СТЕЙКИ | 스테이크 | BÍT TẾT')}),
      venue('Beef',{menu:terms('Bò Bít Tết','Beef Flank Steak','Steak with salad')}),
      venue('Beef and fish',{menu:terms('Bít tết bò với cá hồi')}),
    ]),readSearch({...request,wish:'Steak'}),now,'helpeat','menu_v14',{verifyCulinaryEvidence:true})
    expect(p.foodEvidence?.menu).toEqual(['Beef','Beef and fish'])
    expect(p.candidates.find(c=>c.card.name==='Noodles')?.input.menu).toEqual(['Phở Steak + Đuôi'])
  })

  it('distinguishes chay from cháy and chảy without losing real vegetarian dishes',()=>{
    const p = prepare(sheet([
      venue('Pork',{menu:terms('Ba chỉ rang cháy cạnh')}),
      venue('Crab',{menu:terms('Cua xanh Cà Mau cháy tỏi')}),
      venue('Cheese',{menu:terms('Burger phô mai chảy')}),
      venue('Crispy rice',{menu:terms('Cơm cháy mỡ hành')}),
      venue('Vietnamese',{menu:terms('HỦ TIẾU KHÔ CHAY')}),
      venue('Translated',{menu:terms('Vegetarian cannelloni')}),
    ]),readSearch({...request,wish:'Món chay'}),now,'helpeat','menu_v14',{verifyCulinaryEvidence:true})
    expect(p.foodEvidence?.menu).toEqual(['Translated','Vietnamese'])
    expect(p.candidates.find(c=>c.card.name==='Cheese')?.input.matched_wishes).toEqual([])
  })

  it('gives multicriteria coverage to lower culinary tiers and restitutes linked cautions without relying on the model',()=>{
    const restaurants = [
      ...Array.from({length:8},(_,i)=>venue('Category '+i,{categoryLabels:['Nhà hàng hải sản'],
        features:i===0 ? {quiet:true,live_music:true} : {}})),
      ...['Menu A','Menu B'].map(name=>venue(name,{menu:terms('Tôm sốt tiêu','Cơm chiên'),
        features:{air_conditioning:true,family_friendly:true}})),
      ...Array.from({length:3},(_,i)=>venue('Unrelated '+i,{menu:terms('Hamburger')})),
    ]
    const search=readSearch({...request,wish:'Hải sản, yên tĩnh, phù hợp gia đình, có máy lạnh'})
    const b=prepare(sheet(restaurants),search,now,'helpeat','menu_v14',{adaptive:true,verifyCulinaryEvidence:true})
    const c=prepare(sheet(restaurants),search,now,'helpeat','menu_v14',{refined:true})
    expect(b.candidates.some(x=>x.card.name==='Menu A')).toBe(false)
    expect(c.candidates.filter(x=>x.wishCoverage).map(x=>[x.card.name,x.foodTier,x.group])).toEqual([
      ['Menu A','menu','main'],['Menu B','menu','main'],
    ])
    expect(c.altCount).toBe(0)
    const music=c.candidates.find(x=>x.card.name==='Category 0')!
    const wire=JSON.parse(providerRequest(c).input)
    expect(wire.candidates.find((x:{i:string})=>x.i===music.id).wc).toEqual({l:true})
    const choice={id:music.id,group:'main',reason:'Réponse simulée',cautions:[],unknown:[],unmet:[],dish_refs:[]}
    const checked=validatedChoices({choices:[choice]},c)
    expect(results(c,checked,'simulation').main[0].cautions).toContain(
      'Địa điểm có thông tin về nhạc sống. Cần xác nhận lịch biểu diễn.')
  })

  it('recognizes explicitly vegetarian dishes without promoting headings or ambiguous labels',()=>{
    const p=prepare(sheet([
      venue('Kerala',{menu:terms('Veg Korma','Veg Malai Tikka','Veg Samoosa')}),
      venue('Vegetarian',{menu:terms('Vegetarian cannelloni')}),
      venue('False heading',{menu:terms('Veg Menu','Veg Chicken Curry','Salade de légumes')}),
      venue('False match',{menu:terms('Cua xanh cháy tỏi','Burger phô mai chảy')}),
      venue('Known options without a menu',{features:{vegetarian_options:true}}),
    ]),readSearch({...request,wish:'Món chay'}),now,'helpeat','menu_v14',{refined:true})
    expect(p.candidates.map(x=>x.card.name)).toEqual(['Kerala','Vegetarian'])
    expect(p.altCount).toBe(0)
  })

  it('only forwards relevant alternatives and keeps Japanese preparation ahead of regional alternatives',()=>{
    const p=prepare(sheet([
      venue('Japanese',{cuisines:['japanese'],menu:terms('Sushi')}),
      venue('Japanese-style',{menu:terms('Teriyaki Seabass','Bò lúc lắc')}),
      venue('Korean',{menu:terms('Ribeye Steak','Beef Bulgogi with Rice','Spaghetti Bolognese'),homeScore:5,homeReviewCount:90}),
      venue('Garnish',{menu:terms('Kimchi','Veg soup')}),
      venue('Instant',{menu:terms('Tokbokki ăn liền')}),
      venue('Unrelated',{menu:terms('Bún riêu')}),
    ]),readSearch({...request,wish:'Món Nhật'}),now,'helpeat','menu_v14',{refined:true})
    expect(p.candidates.map(x=>[x.card.name,x.group])).toEqual([
      ['Japanese','main'],['Japanese-style','alternative'],['Korean','alternative'],
    ])
    expect(p.altCount).toBe(2)
    const korean=p.candidates.find(c=>c.card.name==='Korean')!
    const wire=JSON.parse(providerRequest(p).input)
    expect(wire.candidates.find((c:{i:string})=>c.i===korean.id).dm).toEqual([2])
    expect(korean.input.menu).toEqual(['Ribeye Steak','Beef Bulgogi with Rice','Spaghetti Bolognese'])
    const choices=validatedChoices({choices:[{id:korean.id,group:'alternative',reason:'Une alternative régionale.',
      cautions:[],unknown:[],unmet:[],dish_refs:[1,3]}]},p)
    expect(choices).not.toBeNull()
    expect(results(p,choices,'cache').alternatives[0].suggestedDishes).toEqual(['Beef Bulgogi with Rice'])
  })

  it('deduplicates grounded review paraphrases while retaining new concerns and qualifiers',()=>{
    const documented=[
      'Địa điểm có thông tin về nhạc sống. Cần xác nhận lịch biểu diễn.',
      'Đánh giá HOME Reviews · Có những phản ánh riêng biệt về chờ lâu và thiếu theo dõi yêu cầu: khó lấy thực đơn, thanh toán.',
    ]
    const repeated='Nhà hàng có nhạc sống nhưng chưa rõ lịch biểu diễn; một số khách phản ánh chờ lâu hoặc yêu cầu chưa được theo dõi.'
    const novel='Hai khách riêng biệt phản ánh mực chưa làm sạch.'
    const qualified='Một khách ghi nhận nhạc sống rất lớn lúc 20 giờ.'
    expect(mergeCautions(documented,[repeated,novel,qualified])).toEqual([...documented,novel,qualified])
    expect(mergeCautions(documented,[`${repeated}; ${novel}`])).toEqual([...documented,novel])
  })

  it('preserves relevant model choices whose translated menu name is not in the culinary lookup',()=>{
    const p=prepare(sheet([venue('Seafood restaurant',{
      categoryLabels:['Nhà hàng hải sản'],menu:terms('Cua hấp','Seafood Fried Rice'),
    })]),readSearch({...request,wish:'Hải sản'}),now,'helpeat','menu_v14',{refined:true})
    const candidate=p.candidates[0]
    expect(candidate.preferredDishes).toEqual([1])
    const checked=validatedChoices({choices:[{id:candidate.id,group:'main',reason:'Un plat de fruits de mer.',
      cautions:[],unknown:[],unmet:[],dish_refs:[2]}]},p)
    expect(results(p,checked,'cache').main[0].suggestedDishes).toEqual(['Seafood Fried Rice'])
  })

  it('uses the discovery shortlist for distinct documented cuisines before adding similar choices',()=>{
    const restaurants = [
      ...Array.from({length:12},(_,i)=>venue('Vietnamese '+i,{cuisines:['vietnamese'],
        homeScore:5,homeReviewCount:20,menu:terms('Bánh canh')})),
      ...['japanese','italian','indian','scandinavian','french'].map(cuisine=>venue(cuisine,{cuisines:[cuisine]})),
    ]
    const p=prepare(sheet(restaurants),readSearch({...request,wish:''}),now,'helpeat','menu_v14',{refined:true})
    expect(p.candidates).toHaveLength(11)
    expect(new Set(p.candidates.flatMap(c=>c.cuisines)).size).toBe(6)
    expect([p.mainCount,p.altCount]).toEqual([7,3])
  })

  it('keeps negative music observations separate from requests to leave a review or reminders',()=>{
    const negatives=['Một khách phản ánh bị nhắc viết đánh giá','Một khách thấy lựa chọn nhạc khó chịu.',
      'Một khách phải nhắc nhân viên mang món.','Nhiều khách phản ánh máy lạnh không hoạt động.'].map(text=>({text}))
    expect(relevantCautions([{feature:'quiet',expected:true},{feature:'air_conditioning',expected:true}],
      {live_music:true},negatives)).toEqual({liveMusic:true,reviewIndices:[1,3]})
  })

  it('resolves validated dish references only against the chosen restaurant',()=>{
    const p = configure([venue('First',{menu:terms('Tôm sốt tiêu','Cua sốt bơ')}),venue('Second',{menu:terms('Mực nướng')})])
    const [first,second] = p.candidates
    const choice = {id:second.id,group:'main',reason:'Propose des plats du menu.',cautions:[],unknown:[],unmet:[],dish_refs:[1]}
    const cooked = providerRequest(p)
    expect(cooked.model).toBe('gpt-6.1-terra')
    expect(cooked.reasoning.effort).toBe('medium')
    expect(JSON.parse(cooked.input).candidates[0].m).toBeDefined()
    const choices = validatedChoices({choices:[{...choice,id:first.id},choice]},p)
    expect(choices).not.toBeNull()
    expect(results(p,choices,'ai').main.map(item=>item.suggestedDishes)).toEqual([['Tôm sốt tiêu'],['Mực nướng']])
    for (const dish_refs of [[2],[0],[1,1],['Mực nướng'],undefined]) {
      expect(validatedChoices({choices:[{...choice,dish_refs}]},p)).toBeNull()
    }
  })

  it('uses Terra Medium and verified menus on both Helpeat C routes and keeps the legacy request',async()=>{
    const requests:ReturnType<typeof providerRequest>[] = []
    const handler = (channel?:'test',publicHelpeat = false)=>restaurantV12Handler({
      channel, publicHelpeat, testCatalogueV14:true, now:()=>now,model:'terra',
      authorize:async()=>({user:'fixture',scope:'helpeat:fixture',organization:null}),
      catalogue:async()=>sheet([venue('Menu',{categoryLabels:['Nhà hàng hải sản'],menu:terms('Cua sốt bơ')})]),
      reserve:async()=>({state:'reserved',id:'test'}),finish:async()=>{},
      providerKey:()=> 'offline-stub', http:async (_url,init)=>{
        const input = JSON.parse(String(init?.body))
        requests.push(input)
        const value = {id:'r1',group:'main',reason:'Propose du crabe.',cautions:[],unknown:[],unmet:[],
          ...(channel==='test'||publicHelpeat?{dish_refs:[1]}:{})}
        return Response.json({status:'completed',model:input.model,output:[{content:[{type:'output_text',
          text:JSON.stringify({choices:[value]})}]}]})
      },
    })
    const send = () => new Request('https://helpeat.example.test',{method:'POST',body:JSON.stringify({client:'helpeat',...request})})
    const test = await handler('test')(send())
    expect(test.headers.get('X-Helpeat-Cache-Version')).toBe('compact_v1:menu-v14-c-3')
    expect((await test.json()).main[0].suggestedDishes).toEqual(['Cua sốt bơ'])
    const publicRoute = handler(undefined,true)
    const publicResponse = await publicRoute(send())
    expect(publicResponse.headers.get('X-Helpeat-Cache-Version')).toBe('compact_v1:menu-v14-c-3')
    expect((await publicResponse.json()).main[0].suggestedDishes).toEqual(['Cua sốt bơ'])
    const forbidden = await publicRoute(new Request('https://helpeat.example.test',{method:'POST',
      body:JSON.stringify({client:'home',organization:'aaaaaaaa-0000-4000-8000-000000000001',...request})}))
    expect(forbidden.status).toBe(403)
    const current = await handler()(send())
    expect((await current.json()).main[0].suggestedDishes).toBeUndefined()
    expect(requests[0]).toEqual(requests[1])
    expect(requests.map(x=>x.reasoning.effort)).toEqual(['medium','medium','high'])
  })
})
