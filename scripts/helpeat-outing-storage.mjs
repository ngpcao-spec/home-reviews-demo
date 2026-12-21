import {createHash} from 'node:crypto'
import {buildRegionalFragments} from './helpeat-outing-regional-v2-build.ts'

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const bucketName=/^[a-z0-9][a-z0-9-]{1,62}$/
const objectName=sha=>'v2/'+sha+'.gz'

export function storageWriter(base,key,bucket) {
  const origin=new URL(base)
  if(origin.protocol!=='https:'||origin.username||origin.password||origin.port||!bucketName.test(bucket)||!key) {
    throw Error('Configure the private catalogue Storage writer')
  }
  const headers={apikey:key,authorization:'Bearer '+key}
  return async (asset,bytes)=>{
    const url=new URL('/storage/v1/object/'+bucket+'/'+objectName(asset.sha),origin)
    const write=await fetch(url,{headers:{...headers,'content-type':'application/gzip','x-upsert':'false','cache-control':'max-age=86400'},
      body:bytes,method:'POST',signal:AbortSignal.timeout(15000),redirect:'error'})
    if(write.ok) { await write.body?.cancel();return }
    await write.body?.cancel()
    if(![400,409].includes(write.status)) throw Error('catalogue_upload_http_'+write.status)
    const existing=await fetch(url,{headers,signal:AbortSignal.timeout(15000),redirect:'error'})
    if(!existing.ok) throw Error('catalogue_object_http_'+existing.status)
    const hash=createHash('sha256')
    let length=0
    for await(const part of existing.body) {
      length+=part.byteLength
      if(length>asset.gzipBytes) throw Error('catalogue_object_length')
      hash.update(part)
    }
    if(length!==asset.gzipBytes||hash.digest('hex')!==asset.sha) throw Error('catalogue_object_digest')
  }
}

const sourceVersions=`with current as (
  select v.venue,v.id as version,v.parts,v.location
  from private.helpeat_outing_national_work w join private.helpeat_outing_national_version v on v.id=w.version and v.venue=w.venue
  where w.release=$1 and not w.remove
  union all
  select v.venue,v.id as version,v.parts,v.location
  from private.helpeat_outing_national_member m join private.helpeat_outing_national_version v on v.id=m.version
  where m.first_generation<=$2 and (m.last_generation is null or m.last_generation>$2)
    and not exists(select from private.helpeat_outing_national_work w where w.release=$1 and w.venue=m.venue)
)
select venue,version,parts,coalesce(floor(location[0]*4)::integer::text||':'||floor(location[1]*4)::integer::text,'unlocated') tile
from current order by venue`

const detailQuery=`select v.venue,c.body||m.body||i.body||rating.body||reports.body as body
from private.helpeat_outing_national_version v
join private.helpeat_outing_national_blob c on c.key=v.parts->>'core'
join private.helpeat_outing_national_blob m on m.key=v.parts->>'menu'
join private.helpeat_outing_national_blob i on i.key=v.parts->>'images'
join private.helpeat_outing_national_blob rating on rating.key=v.parts->>'rating'
join private.helpeat_outing_national_blob reports on reports.key=v.parts->>$2
where v.id=any($1::bigint[]) order by v.venue`

const chunkQuery=`select c.metadata
from helpeat_regional_storage.chunks c join helpeat_regional_storage.releases r on r.publication=c.publication
join storage.objects o on o.bucket_id=r.bucket and o.name='v2/'||(c.metadata->'asset'->>'sha')||'.gz'
  and o.metadata->>'size'=c.metadata->'asset'->>'gzipBytes'
where c.publication=$1 and r.bucket=$2 order by c.witness`

export async function prepareStoredPublication(client,release,{bucket,write,maxMs=360_000}) {
  if(!uuid.test(release)||!bucketName.test(bucket)||!Number.isSafeInteger(maxMs)||maxMs<1000) throw Error('Invalid Storage qualification settings')
  const {rows:[locked]}=await client.query('select pg_try_advisory_lock(39724704,hashtext($1)) as ok',[release])
  if(!locked.ok) return {release,ready:false,deferred:true}
  const started=performance.now()
  const checkTime=()=>{if(performance.now()-started>maxMs) throw Error('storage_preparation_budget_elapsed')}
  try {
    const {rows:[candidate]}=await client.query(`select r.*,base.generation as base_generation
      from private.helpeat_outing_national_release r left join private.helpeat_outing_national_release base on base.id=r.base
      where r.id=$1 and r.sealed_at is not null and r.ready_at is not null and r.published_at is null and not r.preview and r.failure is null`,[release])
    if(!candidate) throw Error('catalogue_publication_not_prepared')
    const {rows:[permission]}=await client.query('select public from storage.buckets where id=$1',[bucket])
    if(permission?.public!==false) throw Error('catalogue_bucket_is_not_private')
    await client.query(`insert into helpeat_regional_storage.releases(publication,compatibility,bucket)
      values($1,$2,$3) on conflict do nothing`,[release,candidate.compatibility,bucket])
    const {rows:[existing]}=await client.query(`select ready,bucket,compatibility,
      helpeat_regional_storage.objects_present($1) present from helpeat_regional_storage.releases where publication=$1`,[release])
    if(existing.bucket!==bucket||existing.compatibility!==candidate.compatibility) throw Error('catalogue_storage_manifest_mismatch')
    if(existing.ready&&existing.present) return {release,ready:true,reusedPublication:true}

    const versions=(await client.query(sourceVersions,[release,candidate.base_generation])).rows
    if(versions.length!==candidate.expected||new Set(versions.map(row=>row.venue)).size!==candidate.expected) {
      throw Error('catalogue_snapshot_membership_mismatch')
    }
    const previous=(await client.query(chunkQuery,[candidate.base,bucket])).rows.map(row=>row.metadata)
    const resumed=(await client.query(chunkQuery,[release,bucket])).rows.map(row=>row.metadata)
    const written=new Set()
    const result=await buildRegionalFragments({versions,previous,resumed,packedDetails:true,
      async read(kind,locale,batch){
        checkTime()
        const indexQuery=`select v.venue,b.body from private.helpeat_outing_national_version v
          join private.helpeat_outing_national_blob b on b.key=v.parts->>$2 where v.id=any($1::bigint[]) order by v.venue`
        const key=(kind==='detail'?'reports':kind)+(locale==='vi'?'Vi':'Fr')
        return (await client.query(kind==='detail'?detailQuery:indexQuery,[batch.map(row=>row.version),key])).rows.map(row=>[row.venue,row.body])
      },
      async store(asset,bytes){
        checkTime()
        if(written.has(asset.sha)) return
        await write(asset,bytes)
        await client.query(`insert into helpeat_regional_storage.assets values($1,$2,$3) on conflict do nothing`,
          [asset.sha,asset.jsonBytes,asset.gzipBytes])
        written.add(asset.sha)
      },
      async checkpoint(chunk){
        await client.query(`insert into helpeat_regional_storage.chunks values($1,$2,$3) on conflict do nothing`,
          [release,chunk.witness,JSON.stringify(chunk)])
      }})

    checkTime()
    await client.query('begin')
    try {
      const {rows:[current]}=await client.query(`select id from private.helpeat_outing_national_release
        where id=$1 and compatibility=$2 and ready_at is not null and failure is null and published_at is null for update`,[release,candidate.compatibility])
      if(!current) throw Error('catalogue_candidate_changed')
      await client.query(`insert into helpeat_regional_storage.chunks(publication,witness,metadata)
        select $1,x->>'witness',x from jsonb_array_elements($2::jsonb) x on conflict do nothing`,[release,JSON.stringify(result.chunks)])
      const entries=JSON.stringify(result.entries)
      await client.query(`insert into helpeat_regional_storage.entries
        select $1,e.locale,e.venue,e.index,e.discovery,e.detail from
          jsonb_to_recordset($2::jsonb) as e(locale text,venue uuid,index text,discovery text,detail text) on conflict do nothing`,[release,entries])
      const {rows:[verified]}=await client.query(`select helpeat_regional_storage.objects_present($1) as present,
        (select count(*)=$3 from helpeat_regional_storage.entries where publication=$1) and not exists (
          select from jsonb_to_recordset($2::jsonb) e(locale text,venue uuid,index text,discovery text,detail text)
          left join helpeat_regional_storage.entries a on a.publication=$1 and a.language=e.locale and a.venue=e.venue
          where (a.index_sha,a.discovery_sha,a.detail_sha) is distinct from (e.index,e.discovery,e.detail)) as complete`,
        [release,entries,2*candidate.expected])
      if(!verified.present||!verified.complete) throw Error('catalogue_storage_incomplete')
      await client.query('update helpeat_regional_storage.releases set ready_at=coalesce(ready_at,clock_timestamp()) where publication=$1',[release])
      await client.query('commit')
    } catch(error) {await client.query('rollback');throw error}
    return {release,ready:true,venues:versions.length,...result.counts,uploaded:written.size,ms:performance.now()-started}
  } finally {await client.query('select pg_advisory_unlock(39724704,hashtext($1))',[release])}
}
