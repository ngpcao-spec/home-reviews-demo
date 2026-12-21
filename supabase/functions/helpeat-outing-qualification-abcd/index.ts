import { timingSafeEqual } from 'node:crypto'
import process from 'node:process'
import { readNationalOutingE, type NationalIndexHead, type NationalIndexReader } from '../_shared/restaurant-light-v12-national-read.ts'
import { providerRequest, readSearch } from '../_shared/restaurant-light-v12.ts'
import { culinaryWords } from '../_shared/restaurant-light-v12-v14-menu.ts'

const target='https://jyymmmbzfdxyhocucarv.supabase.co'
const pins={1000:'a34226b0-c72b-4b78-a235-33f9d51c0bd3',5000:'84022d3c-c3ac-4a42-b1ab-f2b83f7211f8'}
const compactWishes=new Set(['nha hang am cung','restaurant chaleureux'])
const pending=new Map<string,Promise<NationalIndexHead|null>>()
const encoder=new TextEncoder()

function qualificationReader(variant:string,volume:number,wish:string,stages:Record<string,number>,
  joined:()=>void):NationalIndexReader|undefined {
  if(variant==='A') return undefined
  return async (params,read)=>{
    const compact=(variant==='B'||variant==='D')&&compactWishes.has(culinaryWords(wish))
    const query=compact?{...params,p_discovery:true}:params
    if((variant!=='C'&&variant!=='D')||query.p_boxes.length||!query.p_zone) return read(query)

    // This read carries the request's words and exclusions. It is never placed in the shared map.
    const meta=await read({...query,p_zone:''})
    if(!meta) return null
    if(!meta.lexicon.zones.some(zone=>culinaryWords(zone)===query.p_zone)) return read(query)
    const publicQuery={p_pin:meta.publication,p_started_at:null,p_language:query.p_language,
      p_boxes:[],p_zone:query.p_zone,p_seen:[],p_words:[],p_texts:[],p_discovery:query.p_discovery}
    const key=JSON.stringify([volume,publicQuery.p_pin,publicQuery.p_language,publicQuery.p_zone,publicQuery.p_discovery])
    const running=pending.get(key)
    const request=running??read(publicQuery)
    if(!running) pending.set(key,request)
    const since=performance.now()
    try {
      const region=await request
      if(running) {
        joined()
        stages.shared_wait=performance.now()-since
      }
      if(!region||region.publication!==meta.publication||region.compatibility!==meta.compatibility) {
        throw Error('regional_snapshot_changed')
      }
      return {...meta,items:region.items,sql_ms:meta.sql_ms+(running?0:region.sql_ms)}
    } finally {
      if(!running&&pending.get(key)===request) pending.delete(key)
    }
  }
}

Deno.serve(async request=>{
  if(request.method!=='POST') return new Response(null,{status:405})
  const base=Deno.env.get('SUPABASE_URL')
  if(base!==target||Deno.env.get('HELPEAT_OUTING_NATIONAL_QUALIFICATION')!=='true') return new Response(null,{status:404})
  const token=Deno.env.get('HELPEAT_OUTING_DAILY_WORKER_TOKEN')??''
  const expected=encoder.encode('Bearer '+token),provided=encoder.encode(request.headers.get('authorization')??'')
  if(token.length<32||expected.length!==provided.length||!timingSafeEqual(expected,provided)) return new Response(null,{status:401})
  const now=new Date()
  const minute=now.getUTCHours()*60+now.getUTCMinutes()
  if(minute>=16*60+28&&minute<17*60+12) return Response.json({error:'night_window'},{status:409})

  const started=performance.now(),cpu=process.cpuUsage(),heapBefore=Deno.memoryUsage().heapUsed
  const stages:Record<string,number>=Object.create(null)
  const sqlCalls:Record<string,number>=Object.create(null)
  const sqlErrors:Array<{rpc:string;status:number;sqlstate:string|null}>=[]
  let bytes=0,sharedJoins=0,variant:string|undefined,volume:1000|5000|undefined
  const diagnostics=()=>{
    const {user,system}=process.cpuUsage(cpu)
    return {variant,volume,stages,sql_calls:sqlCalls,sql_errors:sqlErrors,payload_bytes:bytes,shared_joins:sharedJoins,
      edge_cpu_ms:user+system?(user+system)/1000:null,heap_before:heapBefore,heap_after:Deno.memoryUsage().heapUsed,
      edge_execution:Deno.env.get('DENO_EXECUTION_ID')??null,region:Deno.env.get('DENO_REGION')??null,provider_calls:0,
      total_ms:performance.now()-started}
  }
  try {
    const body=await request.json()
    variant=body.variant
    volume=body.volume
    if(!variant||!['A','B','C','D'].includes(variant)||volume!==1000&&volume!==5000) {
      return Response.json({error:'invalid_case'},{status:400})
    }
    const release=pins[volume]
    const query=readSearch(body.search,true,true)
    const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??''
    const transport:typeof fetch=async (input,options)=>{
      const url=new URL(input instanceof Request?input.url:input)
      if(url.origin!==target||!url.pathname.startsWith('/rest/v1/rpc/helpeat_outing_national_')) throw Error('rpc_scope')
      const name=url.pathname.split('_').at(-1)!
      sqlCalls[name]=(sqlCalls[name]??0)+1
      if(volume===1000) url.pathname='/rest/v1/rpc/helpeat_abcd_'+name
      const response=await fetch(url,options)
      if(!response.ok) {
        const fault=await response.json().catch(()=>null)
        const code=typeof fault?.code==='string'&&/^[A-Z0-9]{5}$/.test(fault.code)?fault.code:null
        sqlErrors.push({rpc:name,status:response.status,sqlstate:code})
        return response
      }
      const pull=response.arrayBuffer.bind(response)
      response.arrayBuffer=async()=>{
        const data=await pull()
        bytes+=data.byteLength
        return data
      }
      return response
    }
    let catalogue
    const prepared=await readNationalOutingE(base,key,query,()=>now,{pin:release,received:now},
      report=>{catalogue=report},transport,(phase,ms)=>{stages[phase]=(stages[phase]??0)+ms},
      qualificationReader(variant,volume,query.wish,stages,()=>{sharedJoins++}))
    await prepared.verify()
    const promptAt=performance.now()
    const prompt=encoder.encode(JSON.stringify(providerRequest(prepared.prepared,'terra','compact_v1')))
    stages.prompt=performance.now()-promptAt
    const candidates=prepared.prepared.candidates.map(c=>c.card.id)
    const hash=await crypto.subtle.digest('SHA-256',prompt)
    const prompt_sha256=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
    return Response.json({...diagnostics(),catalogue,publication:prepared.publication,candidate_ids:candidates,prompt_sha256})
  } catch (error) {
    const code=error instanceof Error&&/^[a-zA-Z_]+$/.test(error.message)?error.message:'unavailable'
    return Response.json({...diagnostics(),error:code},{status:503})
  }
})
