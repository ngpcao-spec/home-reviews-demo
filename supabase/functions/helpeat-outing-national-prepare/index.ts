import { timingSafeEqual } from 'node:crypto'
import process from 'node:process'
import { prepareNationalOutingBatch } from '../_shared/restaurant-light-v12-national.ts'
import { readNationalOutingE } from '../_shared/restaurant-light-v12-national-read.ts'
import { readSearch } from '../_shared/restaurant-light-v12.ts'
import type { CatalogueRead } from '../_shared/restaurant-light-v12-catalogue.ts'

const encoder=new TextEncoder()
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
Deno.serve(async request=>{
  if(request.method!=='POST') return new Response(null,{status:405})
  const token=Deno.env.get('HELPEAT_OUTING_DAILY_WORKER_TOKEN')??''
  const expected=encoder.encode('Bearer '+token),supplied=encoder.encode(request.headers.get('authorization')??'')
  if(token.length<32 || expected.length!==supplied.length || !timingSafeEqual(expected,supplied)) return new Response(null,{status:401})
  try {
    const {release,limit,bytes,mode,search}=await request.json()
    const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const base=Deno.env.get('SUPABASE_URL')!
    if(mode==='probe') {
      if(Deno.env.get('HELPEAT_OUTING_NATIONAL_QUALIFICATION')!=='true') return new Response(null,{status:404})
      if(typeof release!=='string'||!uuid.test(release)) return Response.json({error:'invalid_release'},{status:400})
      const query=readSearch(search,true,true)
      const received=new Date(),started=performance.now(),cpu=process.cpuUsage()
      let catalogue:CatalogueRead|undefined
      const prepared=await readNationalOutingE(base,key,query,()=>received,{pin:release,received},read=>{catalogue=read})
      await prepared.verify()
      const usage=process.cpuUsage(cpu)
      return Response.json({publication:prepared.publication,candidates:prepared.prepared.candidates.length,
        catalogue,total_ms:performance.now()-started,cpu_ms:(usage.user+usage.system)/1000,
        memory:Deno.memoryUsage(),provider_calls:0})
    }
    if(typeof release!=='string'||!uuid.test(release)
      ||!Number.isSafeInteger(limit)||limit<1||limit>12||!Number.isSafeInteger(bytes)||bytes<50_000||bytes>2_500_000) {
      return Response.json({error:'invalid_batch'},{status:400})
    }
    const result=await prepareNationalOutingBatch(async (name,parameters)=>{
      const answer=await fetch(new URL('/rest/v1/rpc/helpeat_outing_national_'+name,base),{
        method:'POST',redirect:'error',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},
        body:JSON.stringify(parameters),
      })
      if(!answer.ok) throw Error(name+'_http_'+answer.status)
      return await answer.json()
    },release,{limit,bytes})
    const diagnostics={...result,heap_bytes:Deno.memoryUsage().heapUsed}
    console.info(JSON.stringify({event:'outing_national_preparation',release,...diagnostics}))
    return Response.json(diagnostics)
  }catch(error) {
    console.error(JSON.stringify({event:'outing_national_preparation_failed',error:error instanceof Error?error.message:'unavailable'}))
    return Response.json({error:'preparation_failed'},{status:503})
  }
})
