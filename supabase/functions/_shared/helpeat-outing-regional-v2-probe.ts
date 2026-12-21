import {readNationalOutingE} from './restaurant-light-v12-national-read.ts'
import {providerRequest,readSearch} from './restaurant-light-v12.ts'
import {fragmentDigest,RegionalFragmentCache,regionalV2Reader} from './restaurant-light-v12-regional-v2.ts'
import type {CatalogueRead} from './restaurant-light-v12-catalogue.ts'

type Backend='baseline'|'postgres'|'storage'
type Options={backend:Backend;volume:1000|5000;publication:string;search:unknown;now:Date;useCache:boolean;
  cache:RegionalFragmentCache;base:string;key:string;rpcPrefix:string;meta:string;contacts:string;
  transport?:typeof fetch;download?:(sha:string)=>Promise<Uint8Array>}

const encoder=new TextEncoder()

export async function qualifyRegionalOuting(options:Options) {
  const {base,key,volume,now,publication,backend,cache,useCache,rpcPrefix,download}=options
  const network=options.transport??fetch
  const headers={apikey:key,authorization:'Bearer '+key,'content-type':'application/json'}
  const started=performance.now()
  const stages:Record<string,number>=Object.create(null)
  const sqlCalls:Record<string,number>=Object.create(null)
  const faults:{name:string;status:number;sqlstate:string|null}[]=[]
  const trace=(name:string,ms:number)=>{stages[name]=(stages[name]??0)+ms}
  let pgBytes=0,storageBytes=0,storageRequests=0,hits=0,misses=0,joins=0,catalogue:CatalogueRead|undefined

  const measure=()=>({backend,volume,cache:useCache?'memory':'bypass',stages,sql_calls:sqlCalls,sql_errors:faults,
    pg_bytes:pgBytes,storage_bytes:storageBytes,storage_requests:storageRequests,cache_hits:hits,cache_misses:misses,
    cache_joins:joins,cache_weight:cache.cachedWeight,cache_objects:cache.cachedCount,inflight_weight:cache.inFlightWeight,
    catalogue,total_ms:performance.now()-started,provider_calls:0})

  const transport:typeof fetch=async (input,init)=>{
    const uri=new URL(input instanceof Request?input.url:input)
    if(uri.origin!==base||!uri.pathname.startsWith('/rest/v1/rpc/helpeat_')) throw Error('invalid_regional_rpc')
    const rpc=uri.pathname.split('/').at(-1)!
    const resolved=rpc.startsWith('helpeat_outing_national_')?rpc.replace('helpeat_outing_national_',rpcPrefix):rpc
    uri.pathname='/rest/v1/rpc/'+resolved
    sqlCalls[resolved]=(sqlCalls[resolved]??0)+1
    const at=performance.now()
    const response=await network(uri,init)
    trace('rpc_headers',performance.now()-at)
    if(!response.ok) {
      const body=await response.json().catch(()=>null)
      const code=typeof body?.code==='string'&&/^[A-Z0-9]{5}$/.test(body.code)?body.code:null
      faults.push({name:resolved,status:response.status,sqlstate:code})
      return response
    }
    const pull=response.arrayBuffer.bind(response)
    response.arrayBuffer=async()=>{
      const at=performance.now()
      const data=await pull()
      pgBytes+=data.byteLength
      trace('rpc_body',performance.now()-at)
      return data
    }
    return response
  }

  const rpc=async<T>(name:string,parameters:Record<string,unknown>):Promise<T>=>{
    const response=await transport(new URL('/rest/v1/rpc/'+name,base),{method:'POST',redirect:'error',headers,body:JSON.stringify(parameters)})
    if(!response.ok) throw Error('regional_rpc_unavailable')
    const payload=await response.arrayBuffer()
    const at=performance.now()
    const json=new TextDecoder().decode(payload)
    const parsedAt=performance.now()
    const result=JSON.parse(json) as T
    trace('rpc_utf8',parsedAt-at)
    trace('regional_rpc_parse',performance.now()-parsedAt)
    return result
  }

  try {
    if(backend==='storage'&&!download) throw Error('regional_storage_unavailable')
    const hooks=backend==='baseline'?null:regionalV2Reader({metaName:options.meta,contactsName:options.contacts,rpc,cache,useCache,trace,
      counts:s=>{hits+=s.hits;misses+=s.misses;joins+=s.joins},
      download:backend==='storage'&&download?async ([sha])=>{
        const at=performance.now()
        storageRequests++
        try {
          const bytes=await download(sha)
          storageBytes+=bytes.length
          return bytes
        } finally {trace('storage_download',performance.now()-at)}
      }:undefined})
    const search=readSearch(options.search,true,true)
    const data=await readNationalOutingE(base,key,search,()=>now,{pin:publication,received:now},
      value=>{catalogue=value},transport,trace,hooks?.readIndex,hooks?.readDetails)
    await data.verify()
    const at=performance.now()
    const prompt=encoder.encode(JSON.stringify(providerRequest(data.prepared,'terra','compact_v1')))
    const cards=data.prepared.candidates.map(c=>[c.card,c.preferredDishes,c.alternativeEvidence,c.criteriaEvidence,c.limitations])
    const cardsDigest=encoder.encode(JSON.stringify(cards))
    trace('prompt_and_visible_view',performance.now()-at)
    const [prompt_sha256,visible_sha256]=await Promise.all([fragmentDigest(prompt),fragmentDigest(cardsDigest)])
    return {...measure(),status:200,publication:data.publication,prompt_sha256,visible_sha256,
      candidate_ids:data.prepared.candidates.map(c=>c.card.id),eligible_count:data.prepared.eligibleCount}
  } catch(error) {
    const kind=error instanceof Error && /^[A-Za-z_]+$/.test(error.message)?error.message:'regional_unavailable'
    return {...measure(),status:503,error:kind}
  }
}
