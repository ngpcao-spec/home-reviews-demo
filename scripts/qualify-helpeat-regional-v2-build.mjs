import assert from 'node:assert/strict'
import {createWriteStream,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {once} from 'node:events'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {buildRegionalFragments} from './helpeat-outing-regional-v2-build.ts'

const [fixtureDir,outDir,pgEntry,requested,profile]=process.argv.slice(2)
assert(fixtureDir&&outDir&&pgEntry&&['1000','5000'].includes(requested))
assert(profile===undefined||profile==='storage')
const storageOnly=profile==='storage'
const schema=storageOnly?'helpeat_regional_storage':'helpeat_regional_v2'
const volume=Number(requested)
const fixture=JSON.parse(readFileSync(path.join(fixtureDir,'fixture-'+volume+'.json'),'utf8'))
assert.equal(fixture.port,60927)
assert.equal(fixture.population,volume)
assert.match(fixture.database,/^helpeat_national_qual_\d+$/)
assert.match(fixture.publication,/^[a-f0-9-]{36}$/)
const {default:pg}=await import(pathToFileURL(pgEntry).href)
const client=new pg.Client({host:'127.0.0.1',port:60927,user:'phase1_audit',database:fixture.database,
  application_name:'Helpeat V2 local prepack',statement_timeout:30000})
const output=path.join(outDir,String(volume))
const objects=path.join(output,'objects')
mkdirSync(objects,{recursive:true})
await client.connect()

const pick=(kind,locale)=>kind+(locale==='vi'?'Vi':'Fr')
const detailQuery=`select v.venue, c.body||m.body||i.body||rating.body||reports.body as body
from private.helpeat_outing_national_version v
join private.helpeat_outing_national_blob c on c.key=v.parts->>'core'
join private.helpeat_outing_national_blob m on m.key=v.parts->>'menu'
join private.helpeat_outing_national_blob i on i.key=v.parts->>'images'
join private.helpeat_outing_national_blob rating on rating.key=v.parts->>'rating'
join private.helpeat_outing_national_blob reports on reports.key=v.parts->>$2
where v.id=any($1::bigint[]) order by v.venue`

const opened=performance.now()
let result,publication,same,changed
try {
  await client.query('begin isolation level repeatable read read only')
  publication=(await client.query('select id,generation,compatibility from private.helpeat_outing_national_release where id=$1',[fixture.publication])).rows[0]
  assert(publication)
  const versions=(await client.query(`select v.venue,v.id as version,v.parts,
    coalesce(floor(v.location[0]*4)::integer::text||':'||floor(v.location[1]*4)::integer::text,'unlocated') tile
    from private.helpeat_outing_national_member m join private.helpeat_outing_national_version v on v.id=m.version
    where m.first_generation<=$1::bigint and (m.last_generation is null or m.last_generation>$1::bigint)
    order by v.venue`,[publication.generation])).rows
  assert.equal(versions.length,volume)
  const read=async(kind,locale,batch)=>{
    const ids=batch.map(row=>row.version)
    const statement=kind==='detail'?detailQuery:`select v.venue,b.body from private.helpeat_outing_national_version v
      join private.helpeat_outing_national_blob b on b.key=v.parts->>$2 where v.id=any($1::bigint[]) order by v.venue`
    const key=kind==='detail'?pick('reports',locale):pick(kind,locale)
    return (await client.query(statement,[ids,key])).rows.map(row=>[row.venue,row.body])
  }
  const store=(meta,compressed)=>{
    const file=path.join(objects,meta.sha+'.gz')
    if(!existsSync(file)) writeFileSync(file,compressed,{flag:'wx'})
  }
  result=await buildRegionalFragments({versions,read,store,packedDetails:storageOnly})
  const fullMs=performance.now()-opened
  const repeatAt=performance.now()
  same=await buildRegionalFragments({versions,previous:result.chunks,packedDetails:storageOnly,read:()=>{throw Error('unchanged release read source')},store})
  same={...same.counts,ms:performance.now()-repeatAt}
  assert.equal(same.built,0)
  const updateAt=performance.now()
  const one={...versions[0],parts:{...versions[0].parts,images:versions[0].parts.images+'-simulated'}}
  const delta=await buildRegionalFragments({versions:[one,...versions.slice(1)],previous:result.chunks,packedDetails:storageOnly,read:async(kind,locale,batch)=>{
    const rows=await read(kind,locale,batch)
    return rows.map(([id,body])=>id===one.venue&&kind==='detail'?[id,{...body,photo:'https://example.invalid/illustration.jpg'}]:[id,body])
  },store:()=>{}})
  changed={...delta.counts,ms:performance.now()-updateAt,experiment:'one changed image in one restaurant, same membership, simulated source witness'}
  assert.equal(changed.built,2)
  result.fullMs=fullMs
} finally {await client.end()}

const unique=new Map(result.chunks.map(chunk=>[chunk.asset.sha,chunk.asset]))
const summary={publication,volume,counts:result.counts,initial_build_ms:result.fullMs,
  unique_assets:unique.size,unique_gzip_bytes:[...unique.values()].reduce((sum,x)=>sum+x.gzipBytes,0),
  same,changed,profile:profile??'historical',chunks:result.chunks.map(({locale,kind,tile,ids,asset})=>({locale,kind,tile,size:ids.length,asset}))}
writeFileSync(path.join(output,'manifest.json'),JSON.stringify(summary,null,2)+'\n')

// File used on localhost first and then by the existing restricted test loader.
// All payloads are already compiled, private, and identified by gzip digest.
const sql=createWriteStream(path.join(output,'packed.sql'),{encoding:'utf8'})
async function line(value){if(!sql.write(value+'\n')) await once(sql,'drain')}
await line('begin;')
await line("set local lock_timeout='1200ms'; set local statement_timeout='60s';")
await line(`create temp table regional_assets (like ${schema}.assets) on commit drop;`)
await line(`create temp table regional_entries (like ${schema}.entries) on commit drop;`)
await line(`copy regional_assets (sha,json_bytes,gzip_bytes${storageOnly?'':',pg_body'}) from stdin;`)
for(const [sha,asset] of unique) {
  const fields=[sha,asset.jsonBytes,asset.gzipBytes]
  if(!storageOnly) fields.push(readFileSync(path.join(objects,sha+'.gz')).toString('base64'))
  await line(fields.join('\t'))
}
await line('\\.')
await line('copy regional_entries (publication,language,venue,index_sha,discovery_sha,detail_sha) from stdin;')
for(const entry of result.entries) await line([publication.id,entry.locale,entry.venue,entry.index,entry.discovery,entry.detail].join('\t'))
await line('\\.')
await line(storageOnly?`insert into ${schema}.releases(publication,compatibility,bucket) values('${publication.id}','${publication.compatibility}','helpeat-test-regional-v2') on conflict do nothing;`
  :`insert into ${schema}.releases(publication,compatibility) values('${publication.id}','${publication.compatibility}') on conflict do nothing;`)
await line(`insert into ${schema}.assets select * from regional_assets on conflict do nothing;`)
await line(`insert into ${schema}.entries select * from regional_entries on conflict do nothing;`)
await line(`do $$ begin
  if (select count(*) from ${schema}.entries where publication='${publication.id}')<>${2*volume}
    or exists(select from regional_entries e left join ${schema}.entries s using(publication,language,venue)
      where (e.index_sha,e.discovery_sha,e.detail_sha) is distinct from (s.index_sha,s.discovery_sha,s.detail_sha)) then
    raise exception 'Regional manifest differs';
  end if;
end $$;`)
if(storageOnly) await line(`do $$ begin
  if not ${schema}.objects_present('${publication.id}') then raise exception 'Missing private Storage objects'; end if;
end $$;`)
await line(`update ${schema}.releases set ${storageOnly?'ready_at=clock_timestamp()':'ready=true'} where publication='${publication.id}' and not ready;`)
await line('commit;')
sql.end()
await once(sql,'finish')
console.log(JSON.stringify({...summary,chunks:undefined}))
