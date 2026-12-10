import { AsyncLocalStorage } from 'node:async_hooks'

const env = (key:string) => Deno.env.get('HELPEAT_BENCH_'+key)!
const edgePort = Number(env('EDGE_PORT'))
const restPort = Number(env('REST_PORT'))
const gateway = `http://127.0.0.1:${edgePort}`
const requestFetch = globalThis.fetch.bind(globalThis)
type Reading = {ms:number;bytes:number;projected?:boolean}
const readings = new AsyncLocalStorage<Reading[]>()
const user = {id:env('USER_ID'),aud:'authenticated',role:'authenticated',app_metadata:{provider:'google'},
  user_metadata:{},created_at:'2026-01-01T00:00:00Z',is_anonymous:false}

Deno.env.set('SUPABASE_URL',gateway)
Deno.env.set('SUPABASE_ANON_KEY',env('ANON_KEY'))
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY',env('SERVICE_KEY'))
Deno.env.set('RESTAURANT_LIGHT_V12_PILOTS',user.id)
Deno.env.set('RESTAURANT_LIGHT_V12_TEST_CATALOGUE_V14','true')
Deno.env.set('RESTAURANT_LIGHT_V12_AI_ENABLED','false')
Deno.env.delete('OPENAI_API_KEY')

// Capture the full response between the real Edge catalogue client and PostgREST.
globalThis.fetch = async (input,init) => {
  const url=new URL(input instanceof Request ? input.url : String(input))
  if (url.origin!==gateway) throw Error('Unexpected network destination')
  const method=init?.method ?? (input instanceof Request ? input.method : 'GET')
  if (method==='POST' && /\/rpc\/(?:restaurant_light_v12_(?:helpeat_source|test_projected_source)|helpeat_outing_catalog)$/.test(url.pathname)) {
    const start=performance.now()
    const response=await requestFetch(input,init)
    const body=await response.arrayBuffer()
    const ms=performance.now()-start
    const tail=new TextDecoder().decode(body.slice(-256))
    const projected=tail.match(/"projected"\s*:\s*(true|false)/)?.[1]
    readings.getStore()?.push({ms,bytes:body.byteLength,
      ...(projected===undefined ? {} : {projected:projected==='true'})})
    return new Response(body,{status:response.status,headers:response.headers})
  }
  return requestFetch(input,init)
}

const {createRestaurantLightV12Edge} = await import('../supabase/functions/_shared/restaurant-light-v12-edge.ts')
Deno.env.set('RESTAURANT_LIGHT_V12_TEST_PROJECTION','false')
Deno.env.set('RESTAURANT_LIGHT_V12_TEST_COMMON_CATALOGUE','false')
const baseline = createRestaurantLightV12Edge({test:true})
Deno.env.set('RESTAURANT_LIGHT_V12_TEST_PROJECTION','true')
Deno.env.set('RESTAURANT_LIGHT_V12_TEST_COMMON_CATALOGUE',env('CUTOVER')==='true'?'true':'false')
const projected = createRestaurantLightV12Edge({test:true})

Deno.serve({hostname:'127.0.0.1',port:edgePort},async request=>{
  const {pathname,search}=new URL(request.url)
  if (pathname==='/health') return Response.json({ok:true})
  if (pathname==='/auth/v1/user') return request.headers.get('authorization')===`Bearer ${env('USER_JWT')}`
    ? Response.json(user) : Response.json({message:'Unauthorized'},{status:401})
  if (pathname.startsWith('/rest/v1/')) {
    const headers=new Headers(request.headers)
    for (const name of ['host','connection','content-length','accept-encoding']) headers.delete(name)
    return requestFetch(`http://127.0.0.1:${restPort}${pathname.slice('/rest/v1'.length)}${search}`,{
      method:request.method,headers,
      body:['GET','HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),
    })
  }
  const handler=pathname==='/before' ? baseline : pathname==='/after' ? projected : null
  if (!handler) return new Response(null,{status:404})
  const collected:Reading[]=[]
  const response=await readings.run(collected,()=>handler(request))
  const headers=new Headers(response.headers)
  headers.set('x-helpeat-bench-rpc',JSON.stringify(collected))
  return new Response(response.body,{status:response.status,headers})
})
