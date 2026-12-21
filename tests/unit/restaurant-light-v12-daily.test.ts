// @vitest-environment node
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { describe, expect, it, vi } from 'vitest'
import { captureDailyOutings, compileDailyOutingPart, compileDailyOutings, type DailyOutingCapture }
  from '../../supabase/functions/_shared/restaurant-light-v12-daily-build.ts'
import { outingDailyCheckout } from '../../supabase/functions/_shared/restaurant-light-v12.ts'

const fixture = (path:string) => readFileSync(path,'utf8')
const id = (n:number)=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0')
const restaurant = (n:number)=>({id:id(n),name:n===1?'Hải sản Cô Mai':'Green Home',
  address:'Nha Trang',placeId:'fixture-'+n,zones:['Nha Trang'],menu:[{name:'Tôm nướng'}],reportSheets:[]})
const captured:DailyOutingCapture = {catalogue:{restaurants:[restaurant(1),restaurant(2)],dishTerms:[]},
  revision:627,basis:'a'.repeat(32),culinary:null,evidence:[],capturedAt:'2026-12-20T16:46:23Z',
  bindings:Object.fromEntries([1,2].map(n=>[id(n),{organization:id(90),placeId:'fixture-'+n,
    scope:'establishment:'+id(n),dishes:[id(10+n)],reportsFr:[]}]))}

describe('independent publication worker',()=>{
  it('can restart from the very same capture and never calls the historical writer',async()=>{
    const calls:string[]=[]
    let durable:DailyOutingCapture|null = null
    const rpc = async <T>(name:string,body:Record<string,unknown>):Promise<T> => {
      calls.push(name)
      let answer:unknown
      if (name.endsWith('_claim')) answer={id:id(70),lease:id(71)}
      else if (name.endsWith('_claim_part')) answer={id:id(70),part:1,lease:id(71),capture:durable}
      else if (name.endsWith('_catalog')) answer=captured
      else if (name.endsWith('_store')) {
        durable=body.p_capture as DailyOutingCapture
        answer=true
      } else {
        expect(body.p_checkout).toBe(outingDailyCheckout)
        expect(body.p_part).toBe(1)
        answer=calls.filter(x=>x.endsWith('_finish_part')).length===2
      }
      return answer as T
    }
    expect(await captureDailyOutings(rpc)).toMatchObject({status:'captured',capturedAt:captured.capturedAt})
    await expect(compileDailyOutingPart(rpc)).rejects.toThrow('publication_part_not_staged')
    expect(await compileDailyOutingPart(rpc)).toMatchObject({status:'part_ready',part:1,venues:2})
    expect(calls).toEqual(['helpeat_outing_daily_claim','helpeat_outing_d_catalog','helpeat_outing_daily_store',
      'helpeat_outing_daily_claim_part','helpeat_outing_daily_finish_part',
      'helpeat_outing_daily_claim_part','helpeat_outing_daily_finish_part'])
  })

  it('leaves preparation idle without re-reading the source when no capture is available for recovery',async()=>{
    const rpc = vi.fn(async <T>():Promise<T>=>null as T)
    await expect(compileDailyOutingPart(rpc)).resolves.toEqual({status:'idle'})
    expect(rpc).toHaveBeenCalledExactlyOnceWith('helpeat_outing_daily_claim_part',{})
  })

  it('rejects a mismatched Place ID and both languages retain the same business roster',()=>{
    const valid = compileDailyOutings(captured)
    expect(valid.fr.catalogue.restaurants.map(x=>x.id)).toEqual(valid.vi.catalogue.restaurants.map(x=>x.id))
    expect(valid.details).toEqual(captured.catalogue.restaurants)
    const bad = structuredClone(captured)
    bad.bindings[id(1)].placeId = 'another-venue'
    expect(()=>compileDailyOutings(bad)).toThrow('invalid_venue_binding')
  })
})

it('keeps a bilingual bundle atomic, fenced, read-only and recoverable',async()=>{
  const db = await PGlite.create()
  try {
    await db.exec(fixture('tests/fixtures/helpeat-outing-fast-sources.sql'))
    await db.exec(`
      alter table private.restaurant_dishes alter column dish_id type uuid using null::uuid;
      alter table private.restaurant_dishes add column enabled boolean not null default true;
    `)
    await db.exec(fixture('supabase/migrations/20261221100408_helpeat_outing_daily_publication.sql'))
    const query = async <T>(sql:string,params:unknown[]=[])=>(await db.query<{value:T}>(sql,params)).rows[0]?.value
    const today = await query<string>("select ((now() at time zone 'Asia/Ho_Chi_Minh')::date)::text as value")
    const seed = async (n:number,offset:number,detail:DailyOutingCapture) => {
      const cutoff = await query<string>(`select
        (private.helpeat_outing_daily_midnight($1::date+$2::int)-interval '13 minutes 37 seconds')::text as value`,[today,offset])
      const input = {...detail,capturedAt:cutoff}
      await db.query(`insert into private.helpeat_outing_daily_builds(id,service_day,lease,lease_until)
        values($1,$2::date+$3::int,$4,statement_timestamp()+interval '5 minutes')`,[id(n),today,offset,id(n+10)])
      expect(await query('select public.helpeat_outing_daily_store($1,$2,$3) as value',[id(n),id(n+10),JSON.stringify(input)])).toBe(true)
      const {vi,fr,details,checkout} = compileDailyOutings(input)
      const stage = (frIndex:unknown=fr,labels:unknown={}) => query(
        `select public.helpeat_outing_daily_stage($1,$2,$3,$4,$5,$6,$7) as value`,
        [id(n),id(n+10),checkout,JSON.stringify(vi),JSON.stringify(frIndex),JSON.stringify(details),JSON.stringify(labels)])
      return {stage}
    }
    const index = (locale:string,pin:string|null=null,started:string|null=null) =>
      query<any>('select public.helpeat_outing_daily_index($1,$2,$3) as value',[locale,pin,started])
    const details = (locale:string,pin:string,ids:string[],denied:string[]=[]) =>
      query<any>('select public.helpeat_outing_daily_details($1,$2,$3,$4) as value',[locale,pin,ids,denied])
    const guard = (pin:string,denied:string[]=[]) =>
      query('select public.helpeat_outing_daily_check($1,$2) as value',[pin,denied])
    const switchAt = (offset:number,seconds:number) => query(`select private.helpeat_outing_daily_activate_at(
      private.helpeat_outing_daily_midnight($1::date+$2::int)+$3::int*interval '1 second') as value`,[today,offset,seconds])

    expect(await index('vi')).toBeNull()
    expect(await query("select has_function_privilege('authenticated','public.helpeat_outing_daily_index(text,uuid,timestamptz)','EXECUTE') as value")).toBe(false)
    expect(await query("select has_function_privilege('service_role','public.helpeat_outing_daily_stage(uuid,uuid,text,jsonb,jsonb,jsonb,jsonb)','EXECUTE') as value")).toBe(true)
    for (const n of [1,2]) {
      await db.query('insert into public.establishments values ($1,$2,$3,true)',[id(n),id(90),'fixture-'+n])
      await db.query('insert into private.restaurant_dishes(scope,dish_id,origin) values ($1,$2,$3)',
        [captured.bindings[id(n)].scope,id(10+n),'automatic'])
    }
    const old = await seed(50,-1,captured)
    expect(await old.stage()).toBe(true)
    await db.query(`update private.helpeat_outing_daily_builds set ready_at=captured_at where id=$1`,[id(50)])
    expect(await switchAt(-1,0)).toBe(id(50))
    const before = await index('vi')
    expect(before.publication).toBe(id(50))

    const newer = structuredClone(captured)
    newer.catalogue.restaurants[0].menu[0].name='Tôm sú nướng'
    newer.bindings[id(1)].reportsFr=[{score:null,sheet:{language:'fr'}} as NonNullable<typeof newer.bindings[string]['reportsFr']>[number]]
    const next = await seed(51,0,newer)
    expect(await next.stage({})).toBe(false)
    expect(await switchAt(0,0)).toBeNull()
    expect((await index('vi')).publication).toBe(id(50))
    const prepTime = await query<string>(`select (private.helpeat_outing_daily_midnight($1)-interval '5 minutes')::text as value`,[today])
    expect(await query('select private.helpeat_outing_daily_assemble_at($1) as value',[prepTime])).toBeNull()
    const claimed = await query<{id:string;part:number;lease:string;capture:DailyOutingCapture}>(
      'select private.helpeat_outing_daily_claim_part_at($1) as value',[prepTime])
    expect(claimed).toMatchObject({id:id(51),part:0})
    expect(await query('select private.helpeat_outing_daily_claim_part_at($1) as value',[prepTime])).toBeNull()
    const renewed = await query<typeof claimed>(`select private.helpeat_outing_daily_claim_part_at(
      $1::timestamptz+interval '2 minutes') as value`,[prepTime])
    expect(renewed.lease).not.toBe(claimed.lease)
    expect(renewed.capture).toEqual(claimed.capture)
    expect(await query(`select private.helpeat_outing_daily_claim_part_at(
      $1::timestamptz+interval '4 minutes') as value`,[prepTime])).toBeNull()
    await db.query('update private.helpeat_outing_daily_parts set lease_until=now()+interval \'1 minute\' where publication=$1',[id(51)])
    const part=compileDailyOutings(renewed.capture)
    const finish=(lease:string)=>query('select public.helpeat_outing_daily_finish_part($1,$2,$3,$4,$5,$6,$7) as value',
      [renewed.id,renewed.part,lease,part.checkout,JSON.stringify(part.vi),JSON.stringify(part.fr),JSON.stringify(part.labels)])
    expect(await finish(claimed.lease)).toBe(false)
    expect(await finish(renewed.lease)).toBe(true)
    expect(await query('select private.helpeat_outing_daily_assemble_at($1) as value',[prepTime])).toBe(id(51))
    await db.query('update private.helpeat_outing_daily_builds set ready_at=captured_at where id=$1',[id(51)])
    expect(await switchAt(0,60)).toBeNull()
    expect(await switchAt(0,0)).toBe(id(51))
    expect(await switchAt(0,20)).toBeNull()
    expect((await index('vi')).publication).toBe(id(51))
    expect((await index('fr')).publication).toBe(id(51))
    expect((await details('vi',id(51),[id(1)])).items[0].reportSheets).toEqual([])
    expect((await details('fr',id(51),[id(1)])).items[0].reportSheets).toEqual([{score:null,sheet:{language:'fr'}}])
    const started = await query<string>(`select (private.helpeat_outing_daily_midnight($1)-interval '1 second')::text as value`,[today])
    expect((await index('vi',null,started)).publication).toBe(id(50))
    expect((await index('vi',id(50))).publication).toBe(id(50))
    expect((await details('vi',id(50),[id(1)])).items[0].menu[0].name).toBe('Tôm nướng')
    expect((await details('vi',id(51),[id(1)])).items[0].menu[0].name).toBe('Tôm sú nướng')

    await db.query('insert into private.helpeat_common_changes values ($1,1,7,null)',[id(1)])
    await db.query('update private.restaurant_dishes set enabled=false where dish_id=$1',[id(11)])
    expect((await index('vi')).denied).toEqual([])
    await db.query("update private.restaurant_dishes set origin='manual' where dish_id=$1",[id(11)])
    expect((await index('fr')).denied).toEqual([id(1)])
    expect(await guard(id(51))).toBe(false)
    expect(await details('vi',id(51),[id(1)],[id(1)])).toBeNull()
    expect((await details('fr',id(51),[id(2)],[id(1)])).items[0].id).toBe(id(2))
    await db.query('update public.establishments set active=false where id=$1',[id(2)])
    expect((await index('vi',id(50))).denied).toEqual([id(1),id(2)])
    await db.query('update public.establishments set active=true where id=$1',[id(2)])
    await db.query('insert into private.helpeat_outing_daily_withdrawn values ($1)',[id(2)])
    expect((await index('fr')).denied).toEqual([id(1),id(2)])
    expect(await guard(id(51),[id(1),id(2)])).toBe(true)
    expect(await query("select public.helpeat_outing_daily_zones('vi') as value")).toEqual([])
    expect(await index('vi',id(99))).toBeNull()

    // A stable bilingual match yields a dish mask with the restaurant intact.
    await db.query('update private.helpeat_outing_daily_venues set dish_labels=$1 where publication=$2 and venue=$3',
      [JSON.stringify({[id(11)]:['tôm sú nướng','crevettes grillées']}),id(51),id(1)])
    expect((await index('vi')).denied).toEqual([id(2)])
    expect((await index('fr')).masked).toEqual({[id(1)]:['crevettes grillées','tôm sú nướng']})
    expect(await guard(id(51),[id(2)])).toBe(false)
    expect(await query('select public.helpeat_outing_daily_check($1,$2,$3) as value',
      [id(51),[id(2)],JSON.stringify({[id(1)]:['crevettes grillées','tôm sú nướng']})])).toBe(true)
  } finally { await db.close() }
},30000)
