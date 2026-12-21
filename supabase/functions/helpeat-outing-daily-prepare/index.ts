import { timingSafeEqual } from 'node:crypto'
import { captureDailyOutings, compileDailyOutingPart } from '../_shared/restaurant-light-v12-daily-build.ts'

const encoder = new TextEncoder()

Deno.serve(async request=>{
  if (request.method!=='POST') return new Response(null,{status:405})
  const secret = Deno.env.get('HELPEAT_OUTING_DAILY_WORKER_TOKEN') ?? ''
  const supplied = encoder.encode(request.headers.get('authorization') ?? '')
  const expected = encoder.encode('Bearer '+secret)
  if (secret.length<32 || supplied.length!==expected.length
      || !timingSafeEqual(supplied,expected)) return new Response(null,{status:401})
  try {
    const mode = new URL(request.url).searchParams.get('mode')
    if (mode!=='capture' && mode!=='compile') return new Response(null,{status:400})
    const url = Deno.env.get('SUPABASE_URL')!
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const run = mode==='capture'?captureDailyOutings:compileDailyOutingPart
    const result = await run(async (name,body)=>{
      const response = await fetch(new URL('/rest/v1/rpc/'+name,url),{
        method:'POST',redirect:'error',headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},
        body:JSON.stringify(body),
      })
      if (!response.ok) throw Error(`${name}_http_${response.status}`)
      return await response.json()
    })
    console.info(JSON.stringify({event:'helpeat_outing_daily_prepare',...result}))
    return Response.json(result)
  } catch (error) {
    console.error(JSON.stringify({event:'helpeat_outing_daily_prepare',status:'failed',
      error:error instanceof Error?error.name+': '+error.message:'unavailable'}))
    return Response.json({status:'failed'},{status:503})
  }
})
