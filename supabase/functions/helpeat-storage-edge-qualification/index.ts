import {timingSafeEqual} from 'node:crypto'
import {RegionalFragmentCache,regionalTestBucket} from '../_shared/restaurant-light-v12-regional-v2.ts'
import {qualifyRegionalOuting} from '../_shared/helpeat-outing-regional-v2-probe.ts'

const project='https://jyymmmbzfdxyhocucarv.supabase.co'
const pins={1000:'a34226b0-c72b-4b78-a235-33f9d51c0bd3',5000:'84022d3c-c3ac-4a42-b1ab-f2b83f7211f8'}
const memory=new RegionalFragmentCache()
const encoder=new TextEncoder()
const boot=crypto.randomUUID()
let ordinal=0

Deno.serve(async request=>{
  if(request.method!=='POST') return new Response(null,{status:405})
  if(Deno.env.get('SUPABASE_URL')!==project||Deno.env.get('HELPEAT_OUTING_NATIONAL_QUALIFICATION')!=='true') {
    return new Response(null,{status:404})
  }
  const token=Deno.env.get('HELPEAT_OUTING_DAILY_WORKER_TOKEN')??''
  const expected=encoder.encode('Bearer '+token)
  const supplied=encoder.encode(request.headers.get('authorization')??'')
  if(token.length<32||expected.length!==supplied.length||!timingSafeEqual(expected,supplied)) return new Response(null,{status:401})
  const now=new Date()
  const minute=now.getUTCHours()*60+now.getUTCMinutes()
  if(minute>=16*60+24&&minute<17*60+12) return Response.json({error:'night_window'},{status:409})
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??''
  if(!key) return new Response(null,{status:503})
  const input=await request.json().catch(()=>null)
  const volume:unknown=input?.volume
  if((volume!==1000&&volume!==5000)||!['memory','bypass'].includes(input?.cache)) return new Response(null,{status:400})

  const run=++ordinal
  const heapBefore=Deno.memoryUsage().heapUsed
  const cachedBefore=memory.cachedCount
  const timings={storage_headers_ms:0,storage_body_ms:0}
  const headers={apikey:key,authorization:'Bearer '+key}
  const edgeCache:Record<string,number>=Object.create(null)
  const suffix=volume===1000?'_shadow':''
  const outcome=await qualifyRegionalOuting({backend:'storage',volume,publication:pins[volume],
    search:input.search,now,useCache:input.cache==='memory',cache:memory,base:project,key,
    rpcPrefix:volume===1000?'helpeat_abcd_':'helpeat_outing_national_',meta:'helpeat_regional_storage_meta'+suffix,
    contacts:'helpeat_regional_storage_contacts'+suffix,
    download:async sha=>{
      const started=performance.now()
      const response=await fetch(new URL('/storage/v1/object/'+regionalTestBucket+'/v2/'+sha+'.gz',project),{headers,redirect:'error'})
      const received=performance.now()
      timings.storage_headers_ms+=received-started
      if(!response.ok) throw Error('regional_storage_download_failed')
      const cacheHeader=response.headers.get('cf-cache-status')??response.headers.get('x-cache')??'unreported'
      const cacheStatus=/^[A-Za-z_ -]{1,30}$/.test(cacheHeader)?cacheHeader:'unreported'
      edgeCache[cacheStatus]=(edgeCache[cacheStatus]??0)+1
      const bytes=new Uint8Array(await response.arrayBuffer())
      timings.storage_body_ms+=performance.now()-received
      return bytes
    }})
  const after=Deno.memoryUsage()
  return Response.json({...outcome,...timings,boot,ordinal:run,cached_before:cachedBefore,storage_cache:edgeCache,
    heap_before:heapBefore,heap_after:after.heapUsed,rss_after:after.rss,region:Deno.env.get('DENO_REGION')??null},{status:outcome.status})
})
