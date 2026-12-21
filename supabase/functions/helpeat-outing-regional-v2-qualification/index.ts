import {timingSafeEqual} from 'node:crypto'
import process from 'node:process'
import {fragmentDigest,RegionalFragmentCache,regionalTestBucket} from '../_shared/restaurant-light-v12-regional-v2.ts'
import {qualifyRegionalOuting} from '../_shared/helpeat-outing-regional-v2-probe.ts'

const project='https://jyymmmbzfdxyhocucarv.supabase.co'
const pins={1000:'a34226b0-c72b-4b78-a235-33f9d51c0bd3',5000:'84022d3c-c3ac-4a42-b1ab-f2b83f7211f8'}
const memory=new RegionalFragmentCache()
const encoder=new TextEncoder()
const assetKey=/^[0-9a-f]{64}$/
const mime='application/gzip'
const maxGzip=2*1_048_576
const storage=(host:string,key:string)=>{
  const headers={apikey:key,authorization:'Bearer '+key}
  const url=(sha:string)=>new URL('/storage/v1/object/'+regionalTestBucket+'/v2/'+sha+'.gz',host)
  return {headers,url}
}

Deno.serve(async request=>{
  if(request.method!=='POST') return new Response(null,{status:405})
  if(Deno.env.get('SUPABASE_URL')!==project || Deno.env.get('HELPEAT_OUTING_NATIONAL_QUALIFICATION')!=='true') {
    return new Response(null,{status:404})
  }
  const token=Deno.env.get('HELPEAT_OUTING_DAILY_WORKER_TOKEN')??''
  const expected=encoder.encode('Bearer '+token)
  const supplied=encoder.encode(request.headers.get('authorization')??'')
  if(token.length<32||expected.length!==supplied.length||!timingSafeEqual(expected,supplied)) return new Response(null,{status:401})
  const now=new Date()
  const minute=now.getUTCHours()*60+now.getUTCMinutes()
  if(minute>=16*60+24&&minute<17*60+12) return Response.json({error:'night_window'},{status:409})

  const uri=new URL(request.url)
  const backend=/\/helpeat-regional-v2-(postgres|storage|staging)(?:\/|$)/.exec(uri.pathname)?.[1]
  if(backend!=='postgres'&&backend!=='storage'&&backend!=='staging') return new Response(null,{status:404})
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??''
  if(!key) return new Response(null,{status:503})
  const objects=storage(project,key)
  const job=uri.searchParams.get('stage')
  if(job && backend!=='staging') return new Response(null,{status:404})
  if(job==='bucket') {
    const base=new URL('/storage/v1/bucket',project)
    const headers={...objects.headers,'content-type':'application/json'}
    const existing=await fetch(new URL(base.pathname+'/'+regionalTestBucket,project),{headers,redirect:'error'})
    if(existing.ok) {
      const info=await existing.json()
      return Response.json({private:info.public===false},{status:info.public===false?200:409})
    }
    if(![400,404].includes(existing.status)) return new Response(null,{status:503})
    const created=await fetch(base,{method:'POST',headers,redirect:'error',body:JSON.stringify({id:regionalTestBucket,name:regionalTestBucket,
      public:false,file_size_limit:maxGzip,allowed_mime_types:[mime]})})
    return Response.json({private:created.ok},{status:created.ok?201:503})
  }
  if(job==='asset') {
    const sha=uri.searchParams.get('sha')??''
    const declared=Number(request.headers.get('content-length'))
    if(!assetKey.test(sha)||!Number.isInteger(declared)||declared<1||declared>maxGzip) return new Response(null,{status:400})
    const bytes=new Uint8Array(await request.arrayBuffer())
    if(bytes.length!==declared||await fragmentDigest(bytes)!==sha) return new Response(null,{status:400})
    const write=await fetch(objects.url(sha),{method:'POST',redirect:'error',
      headers:{...objects.headers,'content-type':mime,'x-upsert':'false','cache-control':'max-age=86400'},body:bytes})
    if(write.ok) return Response.json({stored:true},{status:201})
    const old=await fetch(objects.url(sha),{headers:objects.headers,redirect:'error'})
    if(!old.ok || await fragmentDigest(new Uint8Array(await old.arrayBuffer()))!==sha) return new Response(null,{status:503})
    return Response.json({stored:false})
  }
  if(job) return new Response(null,{status:404})

  const cpu=process.cpuUsage(),heapBefore=Deno.memoryUsage().heapUsed
  const input=await request.json().catch(()=>null)
  const volume:unknown=input?.volume
  if((volume!==1000 && volume!==5000) || !['memory','bypass'].includes(input?.cache)) return new Response(null,{status:400})
  if((backend==='staging')!==(input?.baseline===true)) return new Response(null,{status:404})
  const shadow=volume===1000
  const storageCache:Record<string,number>=Object.create(null)
  const outcome=await qualifyRegionalOuting({backend:backend==='staging'?'baseline':backend,volume,publication:pins[volume],
    search:input.search,now,useCache:input.cache==='memory',cache:memory,base:project,key,
    rpcPrefix:shadow?'helpeat_abcd_':'helpeat_outing_national_',meta:'helpeat_regional_v2_meta'+(shadow?'_shadow':''),
    contacts:'helpeat_regional_v2_contacts'+(shadow?'_shadow':''),
    download:async sha=>{
      const response=await fetch(objects.url(sha),{headers:objects.headers,redirect:'error'})
      if(!response.ok) throw Error('regional_storage_download_failed')
      const status=response.headers.get('cf-cache-status')??response.headers.get('x-cache')??'unreported'
      const observation=/^[A-Za-z_ -]{1,30}$/.test(status)?status:'unreported'
      storageCache[observation]=(storageCache[observation]??0)+1
      return new Uint8Array(await response.arrayBuffer())
    }})
  const {user,system}=process.cpuUsage(cpu)
  return Response.json({...outcome,storage_cache:storageCache,heap_before:heapBefore,heap_after:Deno.memoryUsage().heapUsed,
    edge_cpu_ms:user+system?(user+system)/1000:null,region:Deno.env.get('DENO_REGION')??null},{status:outcome.status})
})
