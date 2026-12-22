import {timingSafeEqual} from 'node:crypto'
import {restaurantV12Handler} from '../_shared/restaurant-light-v12-api.ts'
import {readStoredNationalOutingE} from '../_shared/restaurant-light-v12-storage-read.ts'

const base='https://jyymmmbzfdxyhocucarv.supabase.co'
const bucket='helpeat-test-regional-v2'
const expiry=new Date('2026-12-24T14:37:22Z')
const actor='00000000-0000-4000-8000-000000000037'
const encoder=new TextEncoder()
const rpcNames:Record<string,string>={
  helpeat_outing_national_index:'helpeat_abcd_index',helpeat_outing_national_details:'helpeat_abcd_details',
  helpeat_outing_national_check:'helpeat_abcd_check',helpeat_regional_storage_meta:'helpeat_regional_storage_meta_shadow',
  helpeat_regional_storage_contacts:'helpeat_regional_storage_contacts_shadow',
}

const catalogueFetch:typeof fetch=(input,init)=>{
  const url=new URL(input instanceof Request?input.url:input)
  if(url.origin!==base) throw Error('UNAVAILABLE')
  if(url.pathname.startsWith('/storage/v1/object/'+bucket+'/v2/')) return fetch(url,init)
  const alias=rpcNames[url.pathname.split('/').at(-1)??'']
  if(!url.pathname.startsWith('/rest/v1/rpc/')||!alias) throw Error('UNAVAILABLE')
  url.pathname='/rest/v1/rpc/'+alias
  return fetch(url,init)
}

const simulatedProvider:typeof fetch=async(input,init)=>{
  if(String(input)!=='https://api.openai.com/v1/responses'||typeof init?.body!=='string') throw Error('provider_mock_scope')
  const request=JSON.parse(init.body)
  if(request.model!=='gpt-6.1-terra'||request.reasoning?.effort!=='medium') throw Error('provider_mock_model')
  const prompt=JSON.parse(request.input)
  const {candidates}=prompt
  const selected=[...candidates.filter((item:{g:string})=>item.g==='m').slice(0,3),
    ...candidates.filter((item:{g:string})=>item.g==='a').slice(0,1)]
  const choices=selected.map((item:{i:string;g:string;m?:unknown[];dm?:number[]})=>({
    id:item.i,group:item.g==='m'?'main':'alternative',reason:'Sélection de recette simulée.',
    cautions:[],unknown:[],unmet:[],dish_refs:item.dm?.length?item.dm.slice(0,1):item.m?.length?[1]:[],
  }))
  return Response.json({status:'completed',model:request.model,
    output:[{content:[{type:'output_text',text:JSON.stringify({choices})}]}],
    usage:{input_tokens:0,output_tokens:0,output_tokens_details:{reasoning_tokens:0}}})
}

async function assertScope(request:Request,key:string) {
  const now=new Date(),minute=now.getUTCHours()*60+now.getUTCMinutes()
  if(now>=expiry||Deno.env.get('SUPABASE_URL')!==base) return 404
  // The existing night's preparation and publication take precedence.
  if(now.toISOString().startsWith('2026-12-22')&&minute>=16*60+24&&minute<17*60+12) return 409
  const token=Deno.env.get('HELPEAT_OUTING_DAILY_WORKER_TOKEN')??''
  const expected=encoder.encode('Bearer '+token)
  const bearer=request.headers.get('authorization')??''
  const supplied=encoder.encode(bearer)
  if(now<new Date('2026-12-22T16:24:00Z')&&Deno.env.get('HELPEAT_OUTING_NATIONAL_QUALIFICATION')==='true'&&
      token.length>=32&&expected.length===supplied.length&&timingSafeEqual(expected,supplied)) return 200
  if(!/^Bearer [a-f0-9]{64}$/.test(bearer)) return 401
  const digest=await crypto.subtle.digest('SHA-256',encoder.encode(bearer.slice(7)))
  const fingerprint=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('')
  const response=await fetch(base+'/rest/v1/rpc/helpeat_storage_final_auth',{method:'POST',redirect:'error',
    headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({p_fingerprint:fingerprint})})
  return response.ok&&await response.json()===true?200:401
}

async function cleanup(key:string) {
  const headers={apikey:key,authorization:'Bearer '+key,'content-type':'application/json'}
  async function rpc(name:string,parameters:object) {
    const response=await fetch(base+'/rest/v1/rpc/'+name,{method:'POST',headers,redirect:'error',body:JSON.stringify(parameters)})
    if(!response.ok) throw Error('cleanup_rpc')
    return response.json()
  }
  const keys:unknown=await rpc('helpeat_storage_final_gc_claim',{p_limit:2})
  if(!Array.isArray(keys)||keys.length>2||keys.some(sha=>typeof sha!=='string'||!/^[0-9a-f]{64}$/.test(sha))) {
    throw Error('cleanup_scope')
  }
  if(!keys.length) return Response.json({claimed:0,removed:0})
  const result=await fetch(base+'/storage/v1/object/'+bucket,{method:'DELETE',headers,redirect:'error',
    body:JSON.stringify({prefixes:keys.map(sha=>'v2/'+sha+'.gz')})})
  if(!result.ok) throw Error('cleanup_storage')
  await result.body?.cancel()
  const removed=await rpc('helpeat_storage_final_gc_finish',{p_keys:keys})
  return Response.json({claimed:keys.length,removed})
}

Deno.serve(async request=>{
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??''
  if(!key) return new Response(null,{status:503})
  const status=await assertScope(request,key).catch(()=>503)
  if(status!==200) return new Response(null,{status})
  if(request.method!=='POST') return new Response(null,{status:405})
  const operation=new URL(request.url).searchParams.get('operation')
  if(operation==='cleanup') return cleanup(key).catch(()=>Response.json({error:'cleanupUnavailable'},{status:503}))
  if(operation!==null) return new Response(null,{status:404})
  const handler=restaurantV12Handler({publicHelpeat:true,publicSpecialtyD:true,publicCriteriaE:true,model:'terra',
    authorize:async()=>({user:actor,scope:'storage-final-test',organization:null}),
    listZones:async()=>['Hồ Chí Minh','Nha Trang','Hà Nội','Đà Nẵng'],
    catalogue:async()=>{throw Error('UNAVAILABLE')},
    preparePublicOuting:(search,clock,pin,record)=>readStoredNationalOutingE(base,key,bucket,search,clock,pin,record,catalogueFetch),
    providerKey:()=> 'simulated',reserve:async()=>({state:'reserved',id:crypto.randomUUID()}),
    finish:async()=>{},recordSearch:async()=>{},recordTiming:()=>{},http:simulatedProvider,
  })
  const response=await handler(request)
  response.headers.set('x-helpeat-qualification','simulated-terra')
  return response
})
