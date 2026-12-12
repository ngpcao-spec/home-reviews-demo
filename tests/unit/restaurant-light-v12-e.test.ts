import { describe, expect, it, vi } from 'vitest'
import { assessCriteriaE, compileCriterionProofsE, criteriaE, venueReasonE } from '../../supabase/functions/_shared/restaurant-light-v12-e.ts'
import { privateReportText } from '../../supabase/functions/_shared/recommendation-report-facts.ts'
import { prepare, projectCriteriaE, providerRequest, readSearch, results, validatedChoices, type Catalogue } from '../../supabase/functions/_shared/restaurant-light-v12.ts'
import { restaurantV12Handler } from '../../supabase/functions/_shared/restaurant-light-v12-api.ts'

const now = new Date('2026-12-11T06:36:42Z')
const visit = '2026-12-11T12:00:00Z'
const report = {date:'2026-11-08T03:00:00Z',freshness:'corpus_changed'}
const note = (text:string,category='ambiance') => ({text,category,reviews:1})
const assess = (wish:string,source:Parameters<typeof compileCriterionProofsE>[0]) => {
  const criteria = criteriaE(wish).values
  return assessCriteriaE(criteria,compileCriterionProofsE(source,criteria.map(c=>c.feature)),visit)
}
const catalogue:Catalogue = {dishTerms:[],restaurants:[
  {id:'with-cozy',name:'NHÀ HÀNG CẢM ĐỘNG',zones:['Nha Trang'],features:{cozy:{value:true,observed_at:'2026-12-09T02:00:00Z'},quiet:true,live_music:false}},
  {id:'with-conflict',name:'Bún Riêu Cô Hai',zones:['Nha Trang'],features:{cozy:{value:'conflicted'},quiet:true,air_conditioning:true,live_music:true}},
  {id:'without-proof',name:'Bonne note',zones:['Nha Trang'],homeScore:5,homeReviewCount:1200},
  {id:'outside',name:'Autre ville',zones:['Hà Nội'],features:{cozy:true}},
  {id:'closed',name:'Fermé',zones:['Nha Trang'],features:{cozy:true},hours:{
    timezone:'Asia/Ho_Chi_Minh',weekly:[{day:4,status:'closed',label:'',raw:'',intervals:[]},
      {day:5,status:'parsed',label:'',raw:'',intervals:[{start:360,end:540}]}],
  } as Catalogue['restaurants'][number]['hours']},
]}
const body = (wish:string) => ({client:'helpeat',party:2,locale:'vi',mode:'zone',zone:'Nha Trang',
  moment:'custom',visitDateTime:'2026-12-11T19:00',wish})
const plan = (wish:string,criteriaE:boolean,criteriaProjection?: ReturnType<typeof projectCriteriaE>) => prepare(catalogue,
  readSearch(body(wish),true),now,'helpeat','menu_v14',{refined:true,specialtyD:true,criteriaE,criteriaProjection,auditCriteria:true})

describe('Light V12 E',()=>{
  it.each([
    ['Nhà hàng ấm cúng','cozy'],['Nhà hàng yên tĩnh','quiet'],['Restaurant lãng mạn','romantic'],
    ['Restaurant vue mer','sea_view'],['Nhà hàng có phòng riêng','private_room'],['Restaurant climatisé','air_conditioning'],
    ['Musique live','live_music'],['Ngoài trời','outdoor_seating'],['Restaurant en famille','family_friendly'],
    ['Wi-Fi gratuit','free_wifi'],['Bãi đỗ xe miễn phí','free_parking'],['Nha hang am cung','cozy'],
  ])('recognizes %s as %s',(wish,feature)=>{
    expect(criteriaE(wish).values).toEqual([{feature,expected:true,strength:'preferred'}])
  })

  it('scopes culinary text, negations, abstentions and optional or mandatory criteria',()=>{
    expect(criteriaE('Hải sản tươi, không gian ấm cúng, không cần máy lạnh').values)
      .toEqual([{feature:'cozy',expected:true,strength:'preferred'}])
    expect(criteriaE('Không muốn nhạc sống').values).toEqual([{feature:'live_music',expected:false,strength:'preferred'}])
    expect(criteriaE('Sans musique live et calme, terrasse si possible et salle privée obligatoire').values).toEqual([
      {feature:'live_music',expected:false,strength:'preferred'},{feature:'quiet',expected:true,strength:'preferred'},
      {feature:'outdoor_seating',expected:true,strength:'optional'},{feature:'private_room',expected:true,strength:'required'},
    ])
    expect(criteriaE('Phải có máy lạnh và yên tĩnh').values.map(c=>c.strength)).toEqual(['required','required'])
    expect(criteriaE('Không cần máy lạnh').values).toEqual([])
    expect(criteriaE('Calme, mais sans calme').conflicting).toBe(true)
    expect(criteriaE('Serveur chaleureux').values).toEqual([])
    expect(criteriaE('Salade niçoise et bonne cuisine').values).toEqual([])
  })

  it('classifies the four states without treating ratings, staff or missing features as support',()=>{
    const wish = 'Ấm cúng'
    expect(assess(wish,{flags:{cozy:true}})[0].state).toBe('confirmed')
    expect(assess(wish,{flags:{cozy:false}})[0].state).toBe('contradicted')
    expect(assess(wish,{flags:{cozy:'conflicted'}})[0].state).toBe('conflicted')
    expect(assess(wish,{flags:{},declared:{cozy:{value:null,status:'conflicted'}}})[0].state).toBe('conflicted')
    expect(assess(wish,{flags:{},report,notes:{
      positive:[note('Le personnel est chaleureux dans ce restaurant.'),note('Nhân viên ấm áp.', 'service')],negative:[],
    }})[0].state).toBe('unknown')
    expect(assess(wish,{flags:{},report,notes:{
      positive:[note('Không gian ấm cúng.')],negative:[],
    }})[0].evidence[0]).toMatchObject({source:'home_reviews',usable:true,date:report.date,value:true,freshness:'corpus_changed'})
  })

  it('preserves report dates without expiring or downweighting any criterion',()=>{
    const source = {flags:{quiet:true},report,notes:{positive:[],negative:[note('Nhà hàng ồn ào sau 18h.')]}}
    expect(assess('Yên tĩnh',source)[0].state).toBe('conflicted')
    expect(assessCriteriaE(criteriaE('Yên tĩnh').values,compileCriterionProofsE(source,['quiet']),
      '2026-12-11T04:00:00Z')[0].state).toBe('confirmed')
    const old = assess('Vue mer',{flags:{},report:{...report,date:'2026-01-01T00:00:00Z'},
      notes:{positive:[note('Vue mer depuis la salle.')],negative:[]}})[0]
    expect(old.state).toBe('confirmed')
    expect(old.evidence[0]).toMatchObject({source:'home_reviews',usable:true,date:'2026-01-01T00:00:00Z'})
    expect(assess('Yên tĩnh',{...source,report:{...report,date:'2025-01-01T00:00:00Z'}})[0].state).toBe('conflicted')
    expect(assess('Ấm cúng',{flags:{},report:{...report,date:'2025-01-01T00:00:00Z'},
      notes:{positive:[note('Không gian ấm cúng.')],negative:[]}})[0].state).toBe('confirmed')
    expect(assess('Vue mer',{flags:{},report,notes:{positive:[note('Vue mer à proximité.')],negative:[]}})[0].state).toBe('unknown')
    expect(assess('Calme',{flags:{},report,notes:{positive:[note('Le restaurant n’est pas toujours calme.')],negative:[]}})[0].state).toBe('unknown')
  })

  it('retains the room subject in Vietnamese adjective lists without treating family visits as amenities',()=>{
    const point = (text:string)=>({flags:{},report,notes:{positive:[note(text)],negative:[]}})
    expect(assess('Ấm cúng',point('Có khách đánh giá không gian yên tĩnh, ấm cúng và phù hợp đi nhóm.'))[0].state).toBe('confirmed')
    expect(assess('Ấm cúng',point('Bầu không khí ấm cúng.'))[0].state).toBe('confirmed')
    expect(assess('Ấm cúng',point('Không gian yên tĩnh, nhân viên ấm áp.'))[0].state).toBe('unknown')
    expect(assess('Adapté aux familles',point('Un client venu en famille a remarqué la décoration.'))[0].state).toBe('unknown')
  })

  it('distinguishes a noise complaint from a quiet room and outdoor music from outdoor seating',()=>{
    const source = {flags:{},report,notes:{positive:[],negative:[
      note('Tiếng từ quầy pha chế bị một khách cho là phá vỡ sự yên tĩnh. Một cư dân đối diện phản ánh nhạc ngoài trời.'),
    ]}}
    expect(assess('Yên tĩnh',source)[0].state).toBe('contradicted')
    expect(assess('Terrasse',source)[0].state).toBe('unknown')
  })

  it('requires explicit negative evidence and leaves live music schedules unconfirmed',()=>{
    expect(assess('Không muốn nhạc sống',{flags:{}})[0].state).toBe('unknown')
    expect(assess('Không muốn nhạc sống',{flags:{live_music:false}})[0].state).toBe('confirmed')
    expect(assess('Nhạc sống',{flags:{live_music:true}})[0]).toMatchObject({state:'confirmed',scheduled:true})
    expect(assess('Musique live obligatoire',{flags:{live_music:true}})[0]).toMatchObject({state:'unknown',scheduled:true})
  })

  it('does not pad clear criteria with unknown venues or bypass geography and opening times',()=>{
    const e = plan('Nhà hàng ấm cúng',true)
    expect(e.candidates.map(c=>c.card.id)).toEqual(['with-cozy'])
    expect(Object.fromEntries(e.criteriaAudit!.map(a=>[a.id,a.decision]))).toEqual({
      'with-cozy':'candidate','with-conflict':'criterion_unconfirmed','without-proof':'criterion_unconfirmed',
      outside:'outside_area',closed:'scheduled_closed',
    })
    const packed = providerRequest(e,'terra','compact_v1')
    expect(packed.reasoning.effort).toBe('medium')
    expect(JSON.parse(packed.input).candidates[0].ce).toEqual([['confirmed',false,[['g',true,'2026-12-09T02:00:00Z']]]])
    expect(providerRequest(plan('Nhà hàng ấm cúng',true,projectCriteriaE(catalogue)),'terra','compact_v1')).toEqual(packed)
  })

  it('retains unknown optional criteria and has identical neutral ranking and menus',()=>{
    const ids = (p:ReturnType<typeof plan>)=>p.candidates.map(c=>[c.card.id,c.group,c.input.menu])
    expect(ids(plan('Clin d’œil, surprends-moi',true))).toEqual(ids(plan('Clin d’œil, surprends-moi',false)))
    expect(ids(plan('Không cần máy lạnh',true))).toEqual(ids(plan('Không cần máy lạnh',false)))
    expect(providerRequest(plan('Không cần máy lạnh',true),'terra')).toEqual(providerRequest(plan('Không cần máy lạnh',false),'terra'))
    const optional = plan('Calme et climatisation si possible',true)
    expect(optional.candidates.map(c=>c.card.id)).toEqual(['with-conflict','with-cozy'])
    expect(optional.candidates[1].input.unknown_wishes).toHaveLength(1)
    const required = plan('Calme et climatisation obligatoire',true)
    expect(required.unresolved).toBe(false)
    expect(required.candidates.map(c=>c.card.id)).toEqual(['with-conflict'])
  })

  it.each(['NHÀ HÀNG CẢM ĐỘNG','Bún Riêu Cô Hai'])('protects only the official venue title %s',(title)=>{
    const reason = venueReasonE(`${title} est chaleureux. M. Jean Dupont 090 123 4567 ou contact@example.com.`,title,s=>privateReportText(s).text)
    expect(reason).toContain(title)
    expect(reason).toContain('[person redacted]')
    expect(reason).toContain('[contact redacted]')
    expect(reason).not.toMatch(/Jean Dupont|090 123 4567|example\.com/u)
    const masked = privateReportText(title).text
    expect(venueReasonE(masked+' est chaleureux.',title,s=>privateReportText(s).text)).toBe(title+' est chaleureux.')
  })

  it('rejects a visit-time music guarantee even when returned by the mocked model',()=>{
    const p = plan('Nhạc sống',true)
    const [c] = p.candidates
    const raw = {choices:[{id:c.id,group:c.group,reason:c.card.name+' có nhạc sống lúc 19h.',cautions:[],
      unknown:['Chắc chắn có nhạc sống lúc 19h.'],unmet:[],dish_refs:[]}]}
    const item = results(p,validatedChoices(raw,p),'ai').main[0]
    expect(item.reason).not.toContain('19h')
    expect(item.unknown).toEqual(['Địa điểm có thông tin về nhạc sống. Cần xác nhận lịch biểu diễn.'])
  })

  it('can explain a documented music exclusion without promising conditions for the visit',()=>{
    const p = plan('Không muốn nhạc sống',true)
    const [c] = p.candidates
    const raw = {choices:[{id:c.id,group:c.group,reason:'Chắc chắn không có nhạc sống tối nay.',
      cautions:[],unknown:[],unmet:[],dish_refs:[]}]}
    expect(results(p,validatedChoices(raw,p),'ai').main[0].reason).toBe('Thông tin hiện có cho biết địa điểm không có nhạc sống.')
  })

  it.each([
    ['vi',1140,'Bắt đầu mở cửa lúc 19:00 theo lịch.'],
    ['vi',600,'Đang mở cửa lúc 19:00 theo lịch.'],
    ['fr',1140,'Ouvre à 19 h selon les horaires publiés.'],
    ['fr',600,'Ouvert à 19 h selon les horaires publiés.'],
    ['fr',null,'Horaires à confirmer.'],
  ] as const)('formats %s visit hours from a local interval starting at %s',async(locale,start,expected)=>{
    const input = {...body('Nhà hàng ấm cúng'),locale}
    const resting = catalogue.restaurants[0]
    const hours = start===null ? undefined : {timezone:'Asia/Ho_Chi_Minh',weekly:[
      {day:5,label:'',raw:'',status:'parsed' as const,intervals:[{start,end:1320}]},
    ]} as typeof resting.hours
    const frozen = {...catalogue,restaurants:[{...resting,hours}]}
    const raw = {choices:[{id:'r1',group:'main',reason:'Un dîner à deux; selon HOME Reviews le cadre est chaleureux. Ouvre à 20 h.',
      cautions:[],unknown:[],unmet:[],dish_refs:[]}]}
    const http = vi.fn(async(_url:string|URL|Request,options?:RequestInit)=>{
      const sent = JSON.parse(String(options!.body))
      expect(sent.reasoning.effort).toBe('medium')
      return Response.json({status:'completed',model:sent.model,output:[{content:[{type:'output_text',text:JSON.stringify(raw)}]}]})
    })
    const handler = restaurantV12Handler({publicHelpeat:true,publicSpecialtyD:true,publicCriteriaE:true,now:()=>now,
      catalogue:async()=>frozen,authorize:async()=>({user:'fixture',scope:'helpeat',organization:null}),
      providerKey:()=>'fixture',reserve:async()=>({state:'reserved',id:'fixture'}),finish:async()=>{},http})
    const response = await handler(new Request('https://example.test',{method:'POST',body:JSON.stringify(input)}))
    expect(response.status).toBe(200)
    const result = await response.json()
    expect(result.source).toBe('ai')
    expect(result.main[0].reason).toBe(`Un dîner à deux. ${expected} ${locale==='fr'?'Chaleureux':'Ấm cúng'} (Google Maps).`)
    expect(http).toHaveBeenCalledOnce()
  })

  it('uses venue evidence for a free-text amenity even when the user did not request it',()=>{
    const [known, , unknown] = catalogue.restaurants
    const projected:Catalogue = {...catalogue,restaurants:[
      {...known,features:{outdoor_seating:true}},unknown,
    ]}
    const p = prepare(projected,readSearch(body('Nhà hàng'),true),now,'helpeat','menu_v14',
      {refined:true,specialtyD:true,criteriaE:true})
    const choices = validatedChoices({choices:p.candidates.map(c=>({
      id:c.id,group:c.group,reason:'Gợi ý cho hai người, mở từ 20:00. HOME Reviews ghi nhận chỗ ngồi ngoài trời.',
      cautions:[],unknown:[],unmet:[],dish_refs:[],
    }))},p)
    const result = results(p,choices,'cache',true)
    const cards = [...result.main,...result.alternatives]
    expect(cards.find(c=>c.id===known.id)?.reason).toBe(
      'Gợi ý cho hai người. Cần xác nhận giờ mở cửa. Chỗ ngồi ngoài trời (Google Maps).')
    expect(cards.find(c=>c.id===unknown.id)?.reason).toBe('Gợi ý cho hai người. Cần xác nhận giờ mở cửa.')
  })

  it('uses an isolated E cache on the explicitly enabled public and test handlers',async()=>{
    const http = vi.fn(async()=>{ throw Error('unexpected network') })
    const handler = (publicHelpeat:boolean,publicCriteriaE=false,publicSpecialtyD=true) => restaurantV12Handler({
      channel:'test',testCatalogueV14:true,testSpecialtyD:true,testCriteriaE:true,publicHelpeat,publicSpecialtyD,publicCriteriaE,
      now:()=>now,catalogue:async()=>catalogue,authorize:async()=>({user:'test',organization:null,scope:'test'}),http,
    })
    const req = ()=>new Request('https://example.test',{method:'POST',body:JSON.stringify(body('Nhà hàng ấm cúng'))})
    const e = await handler(false)(req())
    const d = await handler(true)(req())
    const publicE = await handler(true,true)(req())
    const publicC = await handler(true,true,false)(req())
    expect(e.headers.get('X-Helpeat-Cache-Version')).toContain('menu-v14-e-2')
    expect(d.headers.get('X-Helpeat-Cache-Version')).toContain('menu-v14-d-')
    expect(publicE.headers.get('X-Helpeat-Cache-Version')).toContain('menu-v14-e-2')
    expect(publicC.headers.get('X-Helpeat-Cache-Version')).toContain('menu-v14-c-3')
    expect((await e.json()).main).toHaveLength(1)
    expect((await publicE.json()).main).toHaveLength(1)
    expect((await d.json()).main.length).toBeGreaterThan(1)
    expect(http).not.toHaveBeenCalled()
  })
})
