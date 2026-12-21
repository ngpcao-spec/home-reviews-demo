import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {prepareStoredPublication} from './helpeat-outing-storage.mjs'

const [fixtureDir,output,pgEntry,requested]=process.argv.slice(2)
assert(fixtureDir&&output&&pgEntry&&['1000','5000','publish'].includes(requested))
const publicationTest=requested==='publish'
const volume=publicationTest?'1000':requested
const rehearsalDatabase=process.env.HELPEAT_STORAGE_REHEARSAL_DB??'helpeat_national_qual_storage_publish'
assert(/^helpeat_national_qual_storage_publish(?:_\d+)?$/.test(rehearsalDatabase))
const fixture=JSON.parse(await readFile(path.join(fixtureDir,'fixture-'+volume+'.json'),'utf8'))
const manifest=JSON.parse(await readFile(path.join(output,volume,'manifest.json'),'utf8'))
assert.equal(fixture.port,60927)
assert.match(fixture.database,/^helpeat_national_qual_\d+$/)
assert.equal(manifest.profile,'storage')
assert.equal(fixture.publication,manifest.publication.id)
const {default:pg}=await import(pathToFileURL(pgEntry).href)
const client=new pg.Client({host:'127.0.0.1',port:60927,user:'phase1_audit',
  database:publicationTest?rehearsalDatabase:fixture.database,
  application_name:'Helpeat Storage offline publication replay',statement_timeout:30000})
await client.connect()
const sql=(file)=>readFile(new URL('./sql/'+file,import.meta.url),'utf8')
const bucket='helpeat-test-regional-v2'
const timer=()=>performance.now()

async function seedStorage(){
  await client.query(`create schema if not exists storage;
    create table if not exists storage.buckets(id text primary key,public boolean not null);
    create table if not exists storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text not null,
      name text not null,metadata jsonb not null,unique(bucket_id,name));`)
  await client.query(await sql('helpeat-outing-storage.sql'))
  const reader=(await sql('helpeat-outing-regional-v2-reader.sql')).replaceAll('helpeat_regional_v2.','helpeat_regional_storage.')
    .replaceAll('__META__','helpeat_regional_storage_meta').replaceAll('__CONTACTS__','helpeat_regional_storage_contacts')
    .replaceAll('__SOURCE__','private').replaceAll('__INDEX__','helpeat_outing_national_index')
    .replaceAll('__CHECK__','helpeat_outing_national_check').replaceAll('__ESTABLISHMENTS__','public.establishments')
  await client.query(reader)
  await client.query('insert into storage.buckets values($1,false) on conflict do nothing',[bucket])
  const assets=[...new Map(manifest.chunks.map(({asset})=>[asset.sha,asset])).values()]
  for(const asset of assets){
    const data=await readFile(path.join(output,volume,'objects',asset.sha+'.gz'))
    assert.equal(data.length,asset.gzipBytes)
    assert.equal(createHash('sha256').update(data).digest('hex'),asset.sha)
  }
  await client.query(`insert into storage.objects(bucket_id,name,metadata)
    select $1,'v2/'||(a->>'sha')||'.gz',jsonb_build_object('size',a->'gzipBytes')
    from jsonb_array_elements($2::jsonb) a on conflict do nothing`,[bucket,JSON.stringify(assets)])
  return {objects:assets.length,scope:'Fichiers gzip locaux vérifiés, métadonnées Storage simulées dans PostgreSQL local'}
}

async function publicationReplay(){
  await client.query(await sql('helpeat-outing-storage-activate.sql'))
  const active=async()=> (await client.query('select release from private.helpeat_outing_national_active')).rows[0].release
  const initial=await active()
  assert.equal(initial,fixture.publication)
  assert((await client.query(`select ready and helpeat_regional_storage.objects_present($1) ready
    from helpeat_regional_storage.releases where publication=$1`,[initial])).rows[0]?.ready,
    'Clone the fixture after loading its prepared Storage manifest')
  const create=async(base)=>{
    const {rows:[release]}=await client.query(`insert into private.helpeat_outing_national_release
      (service_day,base,source_snapshot,cutoff,expected,preview,dictionary,compatibility,captured,sealed_at,ready_at)
      select greatest((select max(service_day)+1 from private.helpeat_outing_national_release),(now() at time zone 'Asia/Ho_Chi_Minh')::date+1),
        id,'storage-replay',now(),expected,false,dictionary,compatibility,expected,now(),now()
      from private.helpeat_outing_national_release where id=$1 returning id,service_day::text`,[base])
    return {id:release.id,at:release.service_day+'T00:00:00+07:00'}
  }
  const write=async(asset,data)=>{
    assert.equal(data.length,asset.gzipBytes)
    assert.equal(createHash('sha256').update(data).digest('hex'),asset.sha)
    await client.query(`insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3) on conflict do nothing`,
      [bucket,'v2/'+asset.sha+'.gz',JSON.stringify({size:asset.gzipBytes})])
  }
  const activate=async(at)=>(await client.query('select private.helpeat_outing_storage_activate($1) id',[at])).rows[0].id
  // The activator receives a simulated future midnight, but the read guard uses
  // PostgreSQL's real clock to admit explicit pins. Align only the cloned row
  // after asserting the switch, to exercise normal FR/VI and session reads.
  const alignClock=async(id)=>client.query('update private.helpeat_outing_national_release set published_at=clock_timestamp() where id=$1',[id])
  const read=async(at,language,pin=null)=>(await client.query(`select public.helpeat_regional_storage_meta($1,$2,$3,'[]'::jsonb,'',
    '{}'::uuid[],'{}'::text[],'{}'::text[],false)->>'publication' id`,[language,pin,at])).rows[0].id
  const a=await create(initial)
  const initialPack=await prepareStoredPublication(client,a.id,{bucket,write})
  assert(initialPack.ready&&initialPack.built>0)
  assert.equal(await active(),initial)
  assert.equal(await activate(a.at),a.id)
  assert.equal(await active(),a.id)
  await alignClock(a.id)
  assert.deepEqual(await Promise.all([read(a.at,'vi'),read(a.at,'fr')]),[a.id,a.id])
  assert.equal(await read(a.at,'fr',initial),initial)

  const b=await create(a.id)
  const unchanged=await prepareStoredPublication(client,b.id,{bucket,write:()=>{throw Error('Unchanged catalogue upload')}})
  assert.equal(unchanged.built,0)
  assert.equal(unchanged.reused,initialPack.built)
  assert.equal(await activate(b.at),b.id)
  assert.equal(await active(),b.id)
  await alignClock(b.id)
  assert.deepEqual(await Promise.all([read(b.at,'vi'),read(b.at,'fr')]),[b.id,b.id])
  assert((await client.query('select helpeat_regional_storage.objects_present($1) present',[b.id])).rows[0].present)

  const c=await create(b.id)
  await client.query(`with seeds as materialized (
    select distinct on (tile) v.*,floor(v.location[0]*4)::text||':'||floor(v.location[1]*4)::text tile,
      'storage-image-'||v.venue::text as new_key
    from private.helpeat_outing_national_member m join private.helpeat_outing_national_version v on v.id=m.version
    where m.last_generation is null and v.location is not null order by tile,v.venue limit 2
  ), blobs as (
    insert into private.helpeat_outing_national_blob(key,body)
    select new_key,b.body||jsonb_build_object('photo','https://example.invalid/'||s.venue||'.jpg') from seeds s
    join private.helpeat_outing_national_blob b on b.key=s.parts->>'images'
    returning key
  ), made as (
    insert into private.helpeat_outing_national_version(venue,material,organization,place_id,scope,dishes,labels,location,regions,zones,parts,lexicon)
    select s.venue,new_key,s.organization,s.place_id,s.scope,s.dishes,s.labels,s.location,s.regions,s.zones,
      jsonb_set(s.parts,'{images}',to_jsonb(s.new_key)),s.lexicon from seeds s join blobs b on b.key=s.new_key
    returning id,venue,material
  )
  insert into private.helpeat_outing_national_work(release,venue,version,material) select $1,venue,id,material from made`,[c.id])
  let attempted=0
  await assert.rejects(prepareStoredPublication(client,c.id,{bucket,write:async(asset,data)=>{
    if(++attempted===2) throw Error('Simulated Storage interruption')
    await write(asset,data)
  }}),/Simulated Storage interruption/)
  const {rows:[partial]}=await client.query(`select r.ready,(select count(*)::integer from helpeat_regional_storage.chunks
    where publication=$1) checkpoints from helpeat_regional_storage.releases r where publication=$1`,[c.id])
  assert.equal(partial.ready,false)
  assert(partial.checkpoints>=1)
  const resumed=await prepareStoredPublication(client,c.id,{bucket,write})
  assert(resumed.ready&&resumed.reused>=partial.checkpoints)
  assert((await prepareStoredPublication(client,c.id,{bucket,write:()=>{throw Error('Resealing wrote an asset')}})).reusedPublication)
  const removed=await client.query(`delete from storage.objects o where bucket_id=$3 and name=(
    select 'v2/'||detail_sha||'.gz' from helpeat_regional_storage.entries where publication=$1
    and detail_sha not in(select detail_sha from helpeat_regional_storage.entries where publication=$2) limit 1)`,[c.id,b.id,bucket])
  assert.equal(removed.rowCount,1)
  assert.equal(await activate(c.at),null)
  assert.equal(await active(),b.id)
  assert.deepEqual(await Promise.all([read(c.at,'vi'),read(c.at,'fr')]),[b.id,b.id])
  const {rows:[failure]}=await client.query(`select status,reason from private.helpeat_outing_national_event
    where service_day=($1::timestamptz at time zone 'Asia/Ho_Chi_Minh')::date`,[c.at])
  assert.deepEqual(failure,{status:'kept_previous',reason:'storage_incomplete_at_midnight'})
  return {initialPack,unchanged,partial,resumed,firstPublication:a,secondPublication:b,rejectedPublication:c,
    sameBilingualRelease:true,previousPinPreserved:true,activeRetainedOnMissingObject:true,failure}
}

try {
  const started=timer(),seed=await seedStorage()
  const results=publicationTest?await publicationReplay():null
  const report={...seed,volume,results,elapsed_ms:timer()-started}
  if(publicationTest) await writeFile(path.join(output,'publication-local.json'),JSON.stringify(report,null,2)+'\n')
  console.log(JSON.stringify(report))
} finally {await client.end()}
