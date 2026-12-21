import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {setTimeout} from 'node:timers/promises'
import {nationalPgDriver} from './helpeat-outing-national.mjs'

const port=Number(process.argv[2])
const output=process.argv[3]
const observeAutomatic=process.argv[4]==='observe-autovacuum'
if(!Number.isSafeInteger(port)||port<1024||port>65535||!output) throw Error('Provide a local PostgreSQL port and output file')
const {Pool}=await nationalPgDriver()
const credentials={host:'127.0.0.1',port,user:'phase1_audit',application_name:'nqmvcc'}
const database='helpeat_outing_mvcc_'+process.pid
const control=new Pool({...credentials,database:'postgres'})
const pool=new Pool({...credentials,database,max:6})
const table='private.source_import_fixture'
const scalar=async(sql,args)=>(await pool.query(sql,args)).rows[0].value

async function importWaves() {
  const durations=[]
  for(let wave=0;wave<6;wave++) {
    await Promise.all(Array.from({length:3},async(_,lane)=>{
      const first=250*(3*wave+lane)+1
      const began=performance.now()
      const job=await pool.query('update '+table+' set revision=revision+1,content=reverse(content) where id >= $1 and id < $2',
        [first,first+250])
      assert.equal(job.rowCount,250)
      durations.push(performance.now()-began)
    }))
  }
  durations.sort((a,b)=>a-b)
  return {samples_ms:durations,median_ms:(durations[8]+durations[9])/2,p95_ms:durations[17],max_ms:durations[17]}
}

async function vacuum() {
  const client=await pool.connect()
  const lines=[]
  const record=notice=>{if(notice.message.includes('vacuum')) lines.push(notice.message)}
  client.on('notice',record)
  try {
    const started=performance.now()
    await client.query('vacuum (verbose, disable_page_skipping) '+table)
    await client.query('select pg_stat_force_next_flush()')
    const value=await counters()
    const heap=lines.find(message=>message.startsWith('finished vacuuming')&&message.includes(table))??''
    const nonRemovable=heap.match(/(\d+) are dead but not yet removable/)
    return {ms:performance.now()-started,...value,dead_not_removable:nonRemovable?Number(nonRemovable[1]):null,notice:lines}
  } finally {
    client.off('notice',record)
    client.release()
  }
}

function counters() {
  return scalar(`select jsonb_build_object('dead_tuples',n_dead_tup,'auto_vacuum_count',autovacuum_count,
    'vacuum_count',vacuum_count) value from pg_stat_user_tables
    where schemaname='private' and relname='source_import_fixture'`)
}

async function observeVacuum(previousCount) {
  const began=performance.now()
  for(;;) {
    const reading=await counters()
    const ms=performance.now()-began
    if(reading.auto_vacuum_count>previousCount||ms>=85_000) {
      return {observed:reading.auto_vacuum_count>previousCount,wait_ms:ms,...reading}
    }
    await setTimeout(3000)
  }
}

await control.query('create database '+database)
try {
  await pool.query(`create schema private;
    create table `+table+` (id int primary key,revision int not null,content text not null)
    with (autovacuum_vacuum_scale_factor=0,autovacuum_vacuum_threshold=100);
    insert into `+table+` select n,0,
      (select string_agg(md5(n::text||':'||i),'' order by i) from generate_series(1,32) p(i))
    from generate_series(1,10000) s(n)`)
  const baseline=await importWaves()
  const before=await vacuum()
  const reader=await pool.connect()
  let inSnapshot,held,visibleBefore,visibleDuring,visibleFresh,xmin,automaticDuring,automaticAfter
  try {
    const began=performance.now()
    await reader.query('begin isolation level repeatable read read only')
    const sqlSum='select sum(revision)::int value from '+table
    visibleBefore=(await reader.query(sqlSum)).rows[0].value
    xmin=(await reader.query('select pg_snapshot_xmin(pg_current_snapshot())::text value')).rows[0].value
    inSnapshot=await importWaves()
    visibleDuring=(await reader.query(sqlSum)).rows[0].value
    visibleFresh=await scalar(sqlSum)
    assert.equal(visibleDuring,visibleBefore)
    assert.equal(visibleFresh-visibleBefore,4500)
    if(observeAutomatic) automaticDuring=await observeVacuum(before.auto_vacuum_count)
    held=await vacuum()
    assert.equal(held.dead_not_removable,4500)
    await reader.query('commit')
    held.read_snapshot_ms=performance.now()-began
  } finally {
    await reader.query('rollback').catch(()=>{})
    reader.release()
  }
  if(observeAutomatic) automaticAfter=await observeVacuum(held.auto_vacuum_count)
  const after=await vacuum()
  assert.equal(after.dead_tuples,0)
  const report={database:'PostgreSQL fixture on loopback',rows:10000,changes_per_pass:4500,payload_bytes_per_row:1024,
    live_parallel_writers:3,provider_calls:0,before,without_snapshot:baseline,during_snapshot:inSnapshot,
    with_snapshot_vacuum:held,after_snapshot_vacuum:after,old_snapshot_visible:visibleDuring,
    new_snapshot_visible:visibleFresh,mvcc_horizon_present:Boolean(xmin),
    autovacuum:{requested:observeAutomatic,during_snapshot:automaticDuring??null,after_snapshot:automaticAfter??null}}
  writeFileSync(output,JSON.stringify(report,null,2)+'\n')
  console.log(JSON.stringify({before:before.dead_tuples,held:held.dead_tuples,after:after.dead_tuples,
    without_snapshot_ms:baseline.median_ms,during_snapshot_ms:inSnapshot.median_ms}))
} finally {
  await pool.end()
  await control.query('drop database if exists '+database)
  await control.end()
}
