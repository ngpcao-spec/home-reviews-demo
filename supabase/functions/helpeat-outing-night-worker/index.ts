import process from 'node:process'
import {digest,packRegionalFragment,type Kind} from '../_shared/restaurant-light-v12-fragment-build.ts'
import {nationalDictionary,prepareNationalOutingBatch} from '../_shared/restaurant-light-v12-national.ts'
import {storageWriter} from '../_shared/restaurant-light-v12-storage-write.ts'
import type {Catalogue} from '../_shared/restaurant-light-v12.ts'

type Admission={release:string;kind:'venues'|'fragment'|'dictionary';bucket:string;limit:number;bytes:number}
type Fragment={id:number;lease:string;kind:Kind;rows:[string,unknown][]}
type ObjectRecord={sha:string;expanded:number;compressed:number;ids:string[]}
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

function nightlyWindow(at=new Date()) {
  const minutes=at.getUTCHours()*60+at.getUTCMinutes()
  return minutes>=17*60&&minutes<23*60
}

async function storeFragments(fragment:Fragment,upload:ReturnType<typeof storageWriter>) {
  const stored:ObjectRecord[]=[]
  const todo=[fragment.rows]
  while(todo.length) {
    const rows=todo.pop()!
    const result=packRegionalFragment(fragment.kind,rows,true)
    if(!result) {
      if(rows.length<2) throw Error('fragment_too_large')
      const middle=Math.ceil(rows.length/2)
      todo.push(rows.slice(middle),rows.slice(0,middle))
      continue
    }
    const {asset,packed}=result
    await upload(asset,new Uint8Array(packed.buffer as ArrayBuffer,packed.byteOffset,packed.byteLength))
    stored.push({sha:asset.sha,expanded:asset.jsonBytes,compressed:asset.gzipBytes,ids:rows.map(([venue])=>venue)})
  }
  return stored
}

Deno.serve(async request=>{
  if(request.method!=='POST') return new Response(null,{status:405})
  if(!nightlyWindow()) return Response.json({error:'outside_nightly_window'},{status:409})
  const base=Deno.env.get('SUPABASE_URL')??''
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??''
  const secret=/^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('authorization')??'')?.[1]
  if(!base||!key||!secret) return new Response(null,{status:401})
  const data=await request.json().catch(()=>null)
  if(!uuid.test(data?.ticket??'')) return new Response(null,{status:400})
  const ticket={p_ticket:data.ticket}
  const headers={apikey:key,authorization:'Bearer '+key,'content-type':'application/json'}
  async function rpc<T>(name:string,body:object):Promise<T> {
    const response=await fetch(new URL('/rest/v1/rpc/'+name,base),{method:'POST',redirect:'error',
      headers,body:JSON.stringify(body),signal:AbortSignal.timeout(16000)})
    if(!response.ok) throw Error(name+'_http_'+response.status)
    return await response.json() as T
  }
  const admission=await rpc<Admission|null>('helpeat_night_authorize',{...ticket,p_fingerprint:digest(secret)}).catch(()=>null)
  if(!admission) return new Response(null,{status:401})

  const started=performance.now(),cpu=process.cpuUsage()
  let ok=false
  let metrics:Record<string,number>={}
  try {
    if(admission.kind==='venues') {
      const result=await prepareNationalOutingBatch((name,parameters)=>rpc('helpeat_night_'+name,{...parameters,...ticket}),admission.release,
        {limit:admission.limit,bytes:admission.bytes})
      if(result.completed!==result.claimed) throw Error('venue_lease_expired')
      metrics=result
    } else if(admission.kind==='fragment') {
      const part=await rpc<Fragment|null>('helpeat_night_fragment',{...ticket,p_release:admission.release})
      if(part) {
        const assets=await storeFragments(part,storageWriter(base,key,admission.bucket))
        const complete=await rpc<boolean>('helpeat_night_fragment_finish',{...ticket,p_release:admission.release,p_id:part.id,p_lease:part.lease,p_assets:assets})
        if(!complete) throw Error('fragment_lease_expired')
        metrics={fragments:assets.length,object_bytes:assets.reduce((bytes,asset)=>bytes+asset.compressed,0)}
      }
    } else {
      const current=await rpc<{stamp:string;words:Catalogue['dishTerms']}|null>('helpeat_night_dictionary',ticket)
      if(current?.words) await rpc('helpeat_night_dictionary_finish',{...ticket,p_stamp:current.stamp,p_terms:nationalDictionary(current.words)})
    }
    ok=true
  } catch(error) {
    console.warn(JSON.stringify({event:'helpeat_night_worker_failure',kind:admission.kind,
      reason:error instanceof Error?error.message:'unknown'}))
  }
  const usage=process.cpuUsage(cpu)
  const cpuMs=(usage.user+usage.system)/1000
  const heap=Deno.memoryUsage().heapUsed
  const elapsed=performance.now()-started
  const completed=await rpc<boolean>('helpeat_night_complete',{...ticket,p_ms:cpuMs||metrics.compile_ms||elapsed,p_heap:heap,p_ok:ok}).catch(()=>false)
  if(completed&&ok&&admission.kind!=='dictionary'&&(cpuMs||elapsed)<500&&heap<96*1048576&&nightlyWindow()){
    await rpc('helpeat_night_nudge',{}).catch(()=>null)
  }
  const result={kind:admission.kind,ok,...metrics,elapsed_ms:elapsed,cpu_ms:cpuMs||null,heap_bytes:heap,provider_calls:0}
  console.info(JSON.stringify({event:'helpeat_night_worker',...result}))
  return Response.json(result,{status:ok?200:503})
})
