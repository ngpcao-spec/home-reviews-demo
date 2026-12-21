import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {qualifyRegionalOuting} from '../supabase/functions/_shared/helpeat-outing-regional-v2-probe.ts'
import {RegionalFragmentCache} from '../supabase/functions/_shared/restaurant-light-v12-regional-v2.ts'
import {readStoredNationalOutingE} from '../supabase/functions/_shared/restaurant-light-v12-storage-read.ts'
import {providerRequest,readSearch} from '../supabase/functions/_shared/restaurant-light-v12.ts'
import {createHash} from 'node:crypto'

const [fixtureDir,output,pgEntry,requested,option]=process.argv.slice(2)
const quick=option==='quick'
const storageOnly=option==='storage'
assert(['1000','5000'].includes(requested))
const volume=Number(requested)
const fixture=JSON.parse(await fs.readFile(path.join(fixtureDir,'fixture-'+volume+'.json'),'utf8'))
assert.equal(fixture.port,60927)
assert.match(fixture.database,/^helpeat_national_qual_\d+$/)
const {default:pg}=await import(pathToFileURL(pgEntry).href)
const manifestSchema=storageOnly?'helpeat_regional_storage':process.env.HELPEAT_REGIONAL_TEST_SCHEMA??'helpeat_regional_v2'
assert(/^helpeat_regional_(?:storage|v2(?:_coarse)?)$/.test(manifestSchema))
const meta=storageOnly?'helpeat_regional_storage_meta':'helpeat_regional_v2_meta'
const contacts=storageOnly?'helpeat_regional_storage_contacts':'helpeat_regional_v2_contacts'
const pool=new pg.Pool({host:'127.0.0.1',port:60927,user:'phase1_audit',database:fixture.database,
  application_name:'Helpeat V2 local replay',statement_timeout:12000,max:6})
const now=new Date('2026-12-21T16:24:00Z')
const base='http://127.0.0.1:60927'
const directory=path.join(output,String(volume),'objects')
const storageCache=new RegionalFragmentCache(),postgresCache=new RegionalFragmentCache()
const shared={party:2,locale:'vi',mode:'zone',zone:'Hồ Chí Minh',origin:null,seen:[],wish:'',moment:'dinner',visitDateTime:'2026-12-22T19:00'}
const gps={mode:'gps',zone:'',origin:{latitude:10.75,longitude:106.75}}
const cases=[['ambiance',{wish:'Nhà hàng ấm cúng'}],['ambiance FR',{wish:'Restaurant chaleureux',locale:'fr'}],
  ['spécialiste',{wish:'Hải sản tươi'}],['plat avec références V14',{wish:'Tôm nướng'}],['pizza FR',{wish:'Pizza sans viande',locale:'fr'}],
  ['cuisine et ambiance',{wish:'Hải sản tươi, không gian ấm cúng'}],['plat et ambiance',{wish:'Tôm nướng, nhà hàng yên tĩnh'}],
  ['exclusion',{wish:'Không hải sản, yên tĩnh'}],['sans critère',{}],['GPS sur frontière',{...gps,wish:'Tôm nướng'}],
  ['GPS découverte',gps],['zone vide',{zone:'Zone fictive de qualification'}]]

const indexArgs=p=>[p.p_language,p.p_pin,p.p_started_at,JSON.stringify(p.p_boxes),p.p_zone,p.p_seen,p.p_words,p.p_texts,p.p_discovery]
const guardedArgs=p=>[p.p_pin,p.p_ids,p.p_guards]
const functions={
  helpeat_outing_national_index:indexArgs,[meta]:indexArgs,
  helpeat_outing_national_details:p=>[p.p_language,...guardedArgs(p)],
  [contacts]:guardedArgs,helpeat_outing_national_check:guardedArgs,
  helpeat_regional_v2_assets:p=>[p.p_keys],
}

async function run(backend,overrides,useCache=false,fault=null,publication=fixture.publication) {
  const transport=async(request,options)=>{
    const uri=new URL(request)
    const name=uri.pathname.split('/').at(-1)
    assert.equal(uri.origin,base)
    if(backend==='application'&&uri.pathname.startsWith('/storage/v1/object/helpeat-test-regional-v2/v2/')){
      assert.match(name,/^[a-f0-9]{64}\.gz$/)
      return new Response(await download(name.slice(0,-3)))
    }
    assert(Object.hasOwn(functions,name))
    if(fault==='guard_unavailable' && name===meta) return Response.json({code:'57014'},{status:500})
    if(fault==='guard_after_hydration' && name==='helpeat_outing_national_check') return Response.json(false)
    const args=functions[name](JSON.parse(options.body))
    const placeholders=args.map((_,i)=>'$'+(i+1)).join(',')
    try {
      const {rows:[row]}=await pool.query('select public.'+name+'('+placeholders+') as value',args)
      return Response.json(row.value)
    } catch(error) {
      const issue={code:error.code}
      if(!quick) console.error(JSON.stringify({rpc:name,reason:error.message,code:error.code}))
      return Response.json(issue,{status:500})
    }
  }
  const download=async sha=>{
    assert.match(sha,/^[a-f0-9]{64}$/)
    const data=await fs.readFile(path.join(directory,sha+'.gz'))
    if(fault==='damaged_object') data[0]^=1
    return data
  }
  if(backend==='application') {
    try {
      const search=readSearch({...shared,...overrides},true,true)
      const data=await readStoredNationalOutingE(base,'local','helpeat-test-regional-v2',search,()=>now,
        {pin:publication,received:now},undefined,transport)
      await data.verify()
      const cards=data.prepared.candidates.map(c=>[c.card,c.preferredDishes,c.alternativeEvidence,c.criteriaEvidence,c.limitations])
      const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
      return {backend,status:200,publication:data.publication,eligible_count:data.prepared.eligibleCount,
        candidate_ids:data.prepared.candidates.map(c=>c.card.id),visible_sha256:digest(cards),
        prompt_sha256:digest(providerRequest(data.prepared,'terra','compact_v1'))}
    } catch(error) {return {backend,status:503,error:error.message}}
  }
  const cache=backend==='postgres'?postgresCache:storageCache
  return qualifyRegionalOuting({backend,volume,publication,search:{...shared,...overrides},now,transport,download,
    base,key:'local',useCache,cache,rpcPrefix:'helpeat_outing_national_',meta,contacts})
}

function equivalent(actual,reference){
  return actual.status===200&&reference.status===200&&actual.publication===reference.publication
    && actual.prompt_sha256===reference.prompt_sha256 && actual.visible_sha256===reference.visible_sha256
    && actual.eligible_count===reference.eligible_count
    && JSON.stringify(actual.candidate_ids)===JSON.stringify(reference.candidate_ids)
}

const data={volume,scope:'PostgreSQL local et fichiers gzip locaux, latence réseau et Storage hébergé exclus',functional:[],perf:[],security:[]}

async function publicationReplay() {
  const client=await pool.connect()
  try {
    await client.query('begin')
    const {rows:[{id:next}]}=await client.query(`insert into private.helpeat_outing_national_release
      (service_day,base,source_snapshot,cutoff,expected,preview,dictionary,compatibility,ready_at,published_at,zones)
      select (select max(service_day)+1 from private.helpeat_outing_national_release),id,'regional-v2-replay',now(),expected,false,
        dictionary,compatibility,now(),now(),zones from private.helpeat_outing_national_release where id=$1 returning id`,[fixture.publication])
    await client.query(`insert into ${manifestSchema}.releases(publication,compatibility)
      select $2,compatibility from ${manifestSchema}.releases where publication=$1`,[fixture.publication,next])
    await client.query(`insert into ${manifestSchema}.entries
      select $2,language,venue,index_sha,discovery_sha,detail_sha from ${manifestSchema}.entries where publication=$1`,[fixture.publication,next])
    await client.query(`update private.helpeat_outing_national_release set superseded_at=now() where id=$1`,[fixture.publication])
    const resolve=async(locale,pin=null)=>{
      const {rows:[row]}=await client.query(`select public.helpeat_regional_v2_meta($1,$2,null,'[]'::jsonb,'',
        array[]::uuid[],array[]::text[],array[]::text[],false)->>'publication' as pin`,[locale,pin])
      return row.pin
    }
    const before=[await resolve('fr'),await resolve('vi'),await resolve('fr',next)]
    assert.deepEqual(before,[fixture.publication,fixture.publication,null])
    await client.query(`update ${manifestSchema}.releases set ready=true where publication=$1`,[next])
    const after=[await resolve('fr'),await resolve('vi'),await resolve('vi',fixture.publication)]
    assert.deepEqual(after,[next,next,fixture.publication])
    await client.query(`update ${manifestSchema}.releases set ready=false where publication=$1`,[next])
    const restored=[await resolve('fr'),await resolve('vi')]
    assert.deepEqual(restored,[fixture.publication,fixture.publication])
    return {bilingual_incomplete_fallback:true,ready_published_atomically:true,previous_session_preserved:true,rollback:true,
      simulated_release:next,scope:'Transaction locale annulée. Le Cron de qualification suit sa propre recette.'}
  } finally { await client.query('rollback');client.release() }
}

async function compare(name,opts,target=null,useCache=false){
  const baseline=await run('baseline',opts)
  const postgres=storageOnly?null:await run('postgres',opts,useCache)
  const storage=await run('storage',opts,useCache)
  const versions=postgres?[baseline,postgres,storage]:[baseline,storage]
  const match=versions.every(version=>equivalent(version,baseline))
  const targetOmitted=!target||versions.every(v=>!v.candidate_ids?.includes(target))
  data.functional.push({name,match,targetOmitted,versions})
  console.log(JSON.stringify({volume,name,match,targetOmitted,versions:versions.map(v=>[v.backend,v.status,v.error,v.candidate_ids?.length,v.prompt_sha256,v.visible_sha256])}))
  return baseline
}

try {
  for(const [name,query] of (quick?cases.slice(0,1):cases)) await compare(name,query)
  if(!quick) {
    const first=data.functional[0].versions[0].candidate_ids[0]
    const place='qualification-'+(Number(first.split('-').at(-1))-1)
    await compare('exclusions cumulatives',{...cases[0][1],seen:[first],seenPlaceIds:[place]},first)

    for(const backend of (storageOnly?['storage']:['postgres','storage'])) for(const cache of [false,true]) for(let i=0;i<3;i++) {
      const result=await run(backend,cases[0][1],cache)
      data.perf.push(result)
    }

    if(volume===1000) {
      function record(kind,result,expected){
        data.security.push({kind,expected,passed:result.status===503&&result.error===expected,status:result.status,result})
      }
      record('objet altéré',await run('storage',cases[0][1],false,'damaged_object'),'invalid_fragment_digest')
      record('garde indisponible',await run('storage',cases[0][1],true,'guard_unavailable'),'regional_rpc_unavailable')
      record('garde finale invalide',await run('storage',cases[0][1],true,'guard_after_hydration'),'outingRefreshResults')

      const toggle=await pool.query('update public.establishments set active=false where id=$1 and active returning id',[first])
      assert.equal(toggle.rowCount,1)
      try { await compare('désactivation après chauffe',cases[0][1],first,true) }
      finally {await pool.query('update public.establishments set active=true where id=$1 and not active',[first])}

      const withdrawn=await pool.query('insert into private.helpeat_outing_national_withdrawn values($1) on conflict do nothing returning venue',[first])
      assert.equal(withdrawn.rowCount,1)
      try { await compare('retrait d’accès après chauffe',cases[0][1],first,true) }
      finally {await pool.query('delete from private.helpeat_outing_national_withdrawn where venue=$1',[first])}

      const {rows:[dish]}=await pool.query(`select v.scope,a.dish_id from private.helpeat_outing_national_version v
        cross join lateral unnest(v.dishes) a(dish_id) where v.venue=$1 and v.labels ? a.dish_id::text order by a.dish_id limit 1`,[first])
      if(dish) {
        const edited=await pool.query("insert into private.restaurant_dishes(scope,dish_id,origin,enabled) values($1,$2,'manual',false) on conflict do nothing returning scope",[dish.scope,dish.dish_id])
        assert.equal(edited.rowCount,1)
        try { await compare('invalidation explicite après chauffe',cases[0][1],null,true) }
        finally {await pool.query("delete from private.restaurant_dishes where scope=$1 and dish_id=$2 and origin='manual' and not enabled",[dish.scope,dish.dish_id])}
      }
      await compare('restauration confirmée',cases[0][1],null,true)
      const invalid='00000000-0000-4000-8000-000000000000'
      record('pin inexistant',await run('storage',cases[0][1],true,null,invalid),'outingRefreshResults')
      if(!storageOnly) data.publication_replay=await publicationReplay()
    }
    if(storageOnly){
      const scenario=cases.find(([name])=>name==='cuisine et ambiance')[1]
      const baseline=data.functional.find(row=>row.name==='cuisine et ambiance').versions[0]
      const application=await run('application',scenario,true)
      const afterGuard=await run('application',scenario,true,'guard_after_hydration')
      data.application={equivalent:equivalent(application,baseline),finalGuard:afterGuard.status===503&&afterGuard.error==='outingRefreshResults'}
      assert.deepEqual(data.application,{equivalent:true,finalGuard:true})
    }
  }
} finally {
  await fs.writeFile(path.join(output,'local-'+volume+(quick?'-smoke':'')+'.json'),JSON.stringify(data,null,2)+'\n')
  await pool.end()
}
assert(data.functional.every(x=>x.match&&x.targetOmitted))
assert(data.security.every(x=>x.passed))
