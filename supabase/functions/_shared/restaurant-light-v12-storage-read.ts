import type {CatalogueRead} from './restaurant-light-v12-catalogue.ts'
import {readNationalOutingE,type NationalAvailabilityCheck} from './restaurant-light-v12-national-read.ts'
import {RegionalFragmentCache,regionalV2Reader} from './restaurant-light-v12-regional-v2.ts'

const memory=new RegionalFragmentCache()
const bucketName=/^[a-z0-9][a-z0-9-]{1,62}$/

export function readStoredNationalOutingE(base:string,key:string,bucket:string,
  search:Parameters<typeof readNationalOutingE>[2],visitClock:Parameters<typeof readNationalOutingE>[3],
  request:Parameters<typeof readNationalOutingE>[4],record?:(read:CatalogueRead)=>void,http=fetch) {
  if(!bucketName.test(bucket)) throw Error('UNAVAILABLE')
  const headers={apikey:key,authorization:'Bearer '+key}
  const timings={bytes:0,transfer_ms:0,rpc_ms:0,storage_ms:0,storage_bytes:0}

  async function body(response:Response) {
    if(!response.ok) throw Error('UNAVAILABLE')
    const started=performance.now()
    const bytes=new Uint8Array(await response.arrayBuffer())
    timings.bytes+=bytes.byteLength
    timings.transfer_ms+=performance.now()-started
    return bytes
  }

  async function rpc<T>(name:string,parameters:Record<string,unknown>) {
    const started=performance.now()
    const response=await http(new URL('/rest/v1/rpc/'+name,base),{method:'POST',redirect:'error',
      headers:{...headers,'content-type':'application/json'},body:JSON.stringify(parameters)})
    const bytes=await body(response)
    timings.rpc_ms+=performance.now()-started
    return JSON.parse(new TextDecoder().decode(bytes)) as T
  }
  const checkAvailability:NationalAvailabilityCheck=async parameters=>{
    const decision=await rpc<{valid:boolean;sql_ms:number}>('helpeat_outing_storage_check_timed',parameters)
    if(!decision||typeof decision.valid!=='boolean'||!Number.isFinite(decision.sql_ms)||decision.sql_ms<0) throw Error('UNAVAILABLE')
    return decision
  }
  const readers=regionalV2Reader({metaName:'helpeat_regional_storage_meta',contactsName:'helpeat_regional_storage_contacts',
    cache:memory,useCache:true,rpc,counts:()=>{},
    trace:(phase,ms)=>{ if(phase==='storage_read') timings.storage_ms+=ms },
    async download([sha]) {
      const url=new URL('/storage/v1/object/'+bucket+'/v2/'+sha+'.gz',base)
      const bytes=await body(await http(url,{headers,redirect:'error'}))
      timings.storage_bytes+=bytes.byteLength
      return bytes
    },
  })

  return readNationalOutingE(base,key,search,visitClock,request,read=>record?.({...read,
    source:'storage',storage_ms:timings.storage_ms,storage_bytes:timings.storage_bytes,
    bytes:read.bytes+timings.bytes,transfer_ms:read.transfer_ms+timings.transfer_ms,rpc_ms:read.rpc_ms+timings.rpc_ms,
  }),http,undefined,readers.readIndex,readers.readDetails,checkAvailability)
}
