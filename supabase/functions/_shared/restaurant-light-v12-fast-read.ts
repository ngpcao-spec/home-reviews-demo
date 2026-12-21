import { buildOutingSearchIndexE, prepare, prepareIndexedOutingE, type OutingSearchIndexE,
  type readSearch, type RestaurantSource } from './restaurant-light-v12.ts'
import { readPublishedOutingD, type CatalogueRead } from './restaurant-light-v12-catalogue.ts'

type Search = ReturnType<typeof readSearch>
type Timed = {sql_ms:number}
type Index = Timed & {publication:string|null; revision:number|null; source:'projected'|'overlay'; index:OutingSearchIndexE|null}
type Detail = Timed & {items:RestaurantSource[]|null}

export async function readFastOutingE(url:string,key:string,search:Search,visitClock:()=>Date,
  record?:(read:CatalogueRead)=>void,http=fetch) {
  const started = performance.now()
  const timing = {sql_ms:0,transfer_ms:0,rpc_ms:0,bytes:0}
  const headers = {apikey:key,authorization:'Bearer '+key,'content-type':'application/json'}
  const locale = search.locale
  async function rpc<T>(name:string,body:Record<string,unknown>) {
    const sent = performance.now()
    const response = await http(new URL('/rest/v1/rpc/'+name,url),{
      method:'POST',redirect:'error',headers,body:JSON.stringify({p_language:locale,...body}),
    })
    if (!response.ok) throw Error('UNAVAILABLE')
    const transferStarted = performance.now()
    const text = await response.arrayBuffer()
    const received = performance.now()
    const data = JSON.parse(new TextDecoder().decode(text)) as T
    timing.transfer_ms += received-transferStarted
    timing.rpc_ms += received-sent
    timing.bytes += text.byteLength
    return data
  }
  function sqlTime(row:Timed) {
    if (!row || !Number.isFinite(row.sql_ms) || row.sql_ms<0) throw Error('UNAVAILABLE')
    timing.sql_ms += row.sql_ms
  }

  const index = await rpc<Index>('helpeat_outing_fast_index',{})
  sqlTime(index)
  const indexBytes = timing.bytes
  if (index.publication && index.index) {
    if (!['projected','overlay'].includes(index.source)
        || !Array.isArray(index.index.catalogue?.restaurants) || !Array.isArray(index.index.catalogue.dishTerms)
        || !index.index.ranking) throw Error('UNAVAILABLE')
    const planningStarted = performance.now()
    let hydrationMs = 0
    const result = await prepareIndexedOutingE(index.index,search,visitClock(),async ids=>{
      const hydrationStarted = performance.now()
      const detail = await rpc<Detail>('helpeat_outing_fast_details',{p_publication:index.publication,p_ids:ids})
      sqlTime(detail)
      if (!Array.isArray(detail.items)) throw Error('UNAVAILABLE')
      hydrationMs = performance.now()-hydrationStarted
      return detail.items
    })
    record?.({...timing,source:index.source,revision:index.revision,fast_publication_hit:true,fast_index_bytes:indexBytes,
      fast_details_bytes:timing.bytes-indexBytes,selection_ms:Math.max(0,performance.now()-planningStarted-hydrationMs)})
    return result
  }

  // A newly invalidated publication is rebuilt by one request. A concurrent
  // request receives an explicit unavailable result until the source is safe.
  // The original catalogue read has no SQL timeout retry on this path.
  const lease = await rpc<string|null>('helpeat_outing_fast_claim',{})
  if (typeof lease!=='string' || !lease) throw Error('UNAVAILABLE')
  let observed:CatalogueRead|undefined
  const catalogue = await readPublishedOutingD(url,key,locale,measurement=>{observed=measurement},http,{retryTimeout:false,lease})
  if (!observed || observed.source==='direct') throw Error('UNAVAILABLE')
  const compiled = buildOutingSearchIndexE(catalogue,locale)
  const details = catalogue.restaurants.map(({culinaryD,...venue})=>venue)
  const installed = await rpc<boolean>('helpeat_outing_fast_publish',{p_lease:lease,p_revision:observed.revision,
    p_source:observed.source,p_index:compiled,p_venues:details})
  if (installed!==true) throw Error('UNAVAILABLE')
  const refreshMs = performance.now()-started
  const planningStarted = performance.now()
  const result = prepare(catalogue,search,visitClock(),'helpeat','menu_v14',{refined:true,specialtyD:true,criteriaE:true})
  record?.({...observed,sql_ms:timing.sql_ms+observed.sql_ms,transfer_ms:timing.transfer_ms+observed.transfer_ms,
    rpc_ms:timing.rpc_ms+observed.rpc_ms,bytes:timing.bytes+observed.bytes,
    fast_publication_hit:false,fast_index_bytes:indexBytes,fast_refresh_ms:refreshMs,selection_ms:performance.now()-planningStarted})
  return result
}
