import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {nationalPgDriver,pgPreparationRpc} from './helpeat-outing-national.mjs'
import {captureNationalSource,splitNationalCaptureRecords} from './helpeat-outing-national-source.mjs'
import {prepareNationalOutingBatch} from '../supabase/functions/_shared/restaurant-light-v12-national.ts'

const port=Number(process.argv[2])
if(!Number.isSafeInteger(port)||port<1024) throw Error('Provide the local PostgreSQL test port')
const {Pool}=await nationalPgDriver()
const settings={host:'127.0.0.1',port,user:'phase1_audit'}
const database='helpeat_national_source_'+process.pid
const control=new Pool({...settings,database:'postgres'})
const connections=new Pool({...settings,database,max:4})
const sourceFile=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const scalar=async(sql,params)=>(await connections.query(sql,params)).rows[0].value
const id=n=>'78000000-0000-4000-8000-'+String(n).padStart(12,'0')

const decimal='{"name":"Phở bò","rating":4.70}'
const large='{"notes":"'+('ô'.repeat(160))+'"}'
assert.deepEqual([...splitNationalCaptureRecords([decimal,decimal,large],60)],[
  '['+decimal+']','['+decimal+']','['+large+']',
])

await control.query('create database '+database)
try {
  await connections.query(sourceFile('tests/fixtures/helpeat-outing-fast-sources.sql')
    .replace(/^create role anon; create role authenticated; create role service_role;\r?\n/m,''))
  await connections.query(`
    alter table private.restaurant_dishes alter column dish_id type uuid using null::uuid;
    alter table private.restaurant_dishes add column enabled boolean not null default true;
    create function private.helpeat_menu_cleanup_ready(uuid)
    returns table(establishment_id uuid,outing_menu jsonb) language sql stable as
    $$ select null::uuid,null::jsonb where false $$;
  `)
  await connections.query(sourceFile('supabase/migrations/20261221120330_helpeat_outing_national_catalogue.sql'))
  for(const n of [1,2]) {
    await connections.query('insert into public.establishments values($1,$2,$3,true)',[id(n),id(99),'source-'+n])
    await connections.query(`insert into private.helpeat_common_catalog values($1,$2,$3,
      '{"homeScore":4.70,"homeReviewCount":150}','[]',null)`,
      [id(n),'source-'+n,JSON.stringify({id:id(n),name:'Source '+n,placeId:'source-'+n,zones:['Nha Trang'],menu:[{name:'Bún cá'}]})])
  }
  const reader=await connections.connect(),writer=await connections.connect()
  try {
    let imported=false
    const proxy={query:async (...args)=>{
      const result=await writer.query(...args)
      if(!imported&&args[0]==='commit') {
        imported=true
        await connections.query(`update private.helpeat_common_catalog set outing_core=(outing_core::jsonb||
          '{"photo":"https://example.invalid/second"}'::jsonb)::text where establishment_id=$1`,[id(2)])
      }
      return result
    }}
    const baseline=await captureNationalSource(reader,proxy,{preview:true,epoch:'native-fixture-test',pageSize:1})
    assert.equal(baseline.examined,2)
    assert.equal(baseline.loaded,2)
    assert.equal(imported,true)
    const frozen=await scalar("select input#>>'{venue,photo}' value from private.helpeat_outing_national_work where release=$1 and venue=$2",
      [baseline.release,id(2)])
    assert.equal(frozen,null)
    assert.equal((await prepareNationalOutingBatch(pgPreparationRpc(writer),baseline.release)).completed,2)
    const next=await captureNationalSource(reader,writer,{preview:true,epoch:'native-fixture-test',pageSize:1})
    assert.equal(next.examined,2)
    assert.equal(next.loaded,1)
    const selected=await scalar("select input#>>'{venue,photo}' value from private.helpeat_outing_national_work where release=$1 and venue=$2",
      [next.release,id(2)])
    assert.equal(selected,'https://example.invalid/second')
    const elapsed=await prepareNationalOutingBatch(pgPreparationRpc(writer),next.release)
    assert.equal(elapsed.completed,1)
    assert.equal(elapsed.reusedProofs,1)
    assert.equal(elapsed.reusedRankings,2)
    await connections.query(`update private.helpeat_common_catalog set outing_core=(outing_core::jsonb||
      '{"updated_at":"2026-12-21T00:00:00Z"}'::jsonb)::text where establishment_id=$1`,[id(2)])
    const timestampOnly=await captureNationalSource(reader,writer,{preview:true,epoch:'native-fixture-test',pageSize:1})
    assert.equal(timestampOnly.loaded,1)
    const untouched=await prepareNationalOutingBatch(pgPreparationRpc(writer),timestampOnly.release)
    assert.equal(untouched.claimed,0)
    await connections.query(`update private.helpeat_common_catalog set outing_core=
      (outing_core::jsonb||jsonb_build_object('notes',repeat('ô',18000)))::text`)
    let writtenPages=0,commits=0
    const segmentedWriter={query(...args){
      if(args[0].includes('helpeat_outing_national_capture_page(')) writtenPages+=1
      if(args[0]==='commit') commits+=1
      return writer.query(...args)
    }}
    const segmented=await captureNationalSource(reader,segmentedWriter,{
      preview:true,epoch:'native-fixture-test',pageSize:2,maxWriterPageBytes:50_000,
    })
    assert.equal(segmented.examined,2)
    assert.equal(segmented.loaded,2)
    assert.equal(writtenPages,2)
    assert.equal(commits,1)
    console.log(JSON.stringify({same_snapshot_during_concurrent_commit:true,following_capture_picked_up_change:true,
      initial_rows:baseline.examined,following_payloads:next.loaded,segmented_writer_pages:writtenPages,
      segmented_writer_transactions:commits,reused_culinary:elapsed.reusedProofs,
      reused_ranking:elapsed.reusedRankings,timestamp_only_rebuilt:untouched.completed}))
  } finally {reader.release();writer.release()}
} finally {
  await connections.end()
  await control.query('drop database if exists '+database)
  await control.end()
}
