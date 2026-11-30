import { prepare, providerRequest, readSearch, results, searchIdentity, validatedChoices, version, type Catalogue } from './restaurant-light-v12.ts'

type Audience = {kind:'home'; organization:string} | {kind:'helpeat'}
type Identity = {user:string; scope:string; organization:string | null}
type Options = {
  authorize:(request:Request,audience:Audience)=>Promise<Identity>
  catalogue:(organization:string|null,locale:string)=>Promise<Catalogue>
  reserve?:(user:string,hash:string)=>Promise<{state:string; id?:string; result?:unknown}>
  finish?:(id:string,result:unknown,metrics:Record<string,unknown>)=>Promise<void>
  providerKey?:()=>string
  model?:'sol'|'terra'
  prices?:{input:number; cached:number; output:number}
  http?: typeof fetch
  now?:()=>Date
  origin?:string
}
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const errors = new Set(['invalidOuting','outingChooseZone','outingGpsUnavailable','invalidOutingTime','INVALID_RECOMMENDATION_REQUEST'])

async function readBody(request:Request) {
  const reader = request.body?.getReader()
  if (!reader) throw Error('invalidOuting')
  let size = 0, content = ''
  const decoder = new TextDecoder()
  try {
    for (;;) {
      const {done,value} = await reader.read()
      if (done) return JSON.parse(content+decoder.decode())
      size += value.byteLength
      if (size > 16_384) { await reader.cancel(); throw Error('invalidOuting') }
      content += decoder.decode(value,{stream:true})
    }
  } catch { throw Error('invalidOuting') }
  finally { reader.releaseLock() }
}

export function restaurantV12Handler(options: Options) {
  const http = options.http ?? fetch
  const now = options.now ?? (()=>new Date())
  const headers = {'Access-Control-Allow-Origin':options.origin ?? 'https://ngpcao-spec.github.io',
    'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization,apikey,x-client-info,content-type',
    'Cache-Control':'no-store','Vary':'Origin'}
  const reply = (data:unknown,status=200)=>Response.json(data,{status,headers})

  return async (request:Request) => {
    if (request.headers.has('origin') && request.headers.get('origin') !== headers['Access-Control-Allow-Origin']) {
      return reply({error:'forbidden'},403)
    }
    if (request.method === 'OPTIONS') return new Response(null,{status:204,headers})
    if (request.method !== 'POST') return reply({error:'invalidOuting'},405)
    try {
      const raw = await readBody(request)
      if (!raw || !['home','helpeat'].includes(raw?.client)
        || raw.client==='home' && (typeof raw.organization!=='string' || !uuid.test(raw.organization))) throw Error('invalidOuting')
      const identity = await options.authorize(request,raw.client==='home' ? {kind:'home',organization:raw.organization} : {kind:'helpeat'})
      if (raw.action === 'zones') {
        const catalog = await options.catalogue(identity.organization,raw.locale==='fr'?'fr':'vi')
        const zones = [...new Set(catalog.restaurants.flatMap(x=>(x.zones ?? []).filter(Boolean)))].sort()
        return reply({version,zones})
      }
      const search = readSearch(raw)
      const p = prepare(await options.catalogue(identity.organization,search.locale),search,now())
      if (!p.candidates.length) return reply(results(p,null,'presel'))
      const key = options.providerKey?.()
      if (!key || !options.reserve || !options.finish) return reply(results(p,null,'presel'))
      const input = providerRequest(p,options.model)
      const attempt = await options.reserve(identity.user,await searchIdentity(p,identity.scope,input))
      if (attempt.state === 'ok') {
        const choices = validatedChoices(attempt.result,p)
        return reply(results(p,choices,choices?'cache':'fallback'))
      }
      if (attempt.state !== 'reserved' || !attempt.id) return reply(results(p,null,attempt.state==='pending'?'pending':'fallback'))
      const started = performance.now()
      let provider
      let choices: ReturnType<typeof validatedChoices> = null
      let errorCode: string | null = null
      try {
        const response = await http('https://api.openai.com/v1/responses',{method:'POST',redirect:'error',signal:AbortSignal.timeout(45_000),
          headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(input)})
        if (!response.ok) throw Error('provider_http')
        provider = await response.json()
        if (provider.status!=='completed' || provider.model!==input.model || !Array.isArray(provider.output)) throw Error('provider_incomplete')
        const content = provider.output.flatMap((item:{content?:unknown[]})=>Array.isArray(item.content)?item.content:[])
          .find((item:{type?:string; text?:string})=>item?.type==='output_text')?.text
        choices = validatedChoices(JSON.parse(content ?? ''),p)
        if (!choices) throw Error('provider_output')
      } catch (error) {
        errorCode = error instanceof Error && /^provider_/.test(error.message) ? error.message : 'provider_error'
      }
      const usage = provider?.usage ?? {}
      const count = (x:unknown):number|null => typeof x==='number' && Number.isInteger(x) && x>=0 ? x : null
      const inputTokens = count(usage.input_tokens), outputTokens = count(usage.output_tokens)
      const cached = Math.min(inputTokens ?? 0,count(usage.input_tokens_details?.cached_tokens) ?? 0)
      const cost = options.prices && inputTokens!==null && outputTokens!==null
        ? ((inputTokens-cached)*options.prices.input+cached*options.prices.cached+outputTokens*options.prices.output)/1e6 : null
      const metrics = {version,model:input.model,effort:input.reasoning.effort,input_tokens:inputTokens,output_tokens:outputTokens,
        reasoning_tokens:count(usage.output_tokens_details?.reasoning_tokens),cached_input_tokens:cached,estimated_usd:cost,
        duration_ms:Math.round(performance.now()-started),candidates:p.candidates.length,results:choices?.length??0,error:errorCode}
      try { await options.finish(attempt.id,choices?{choices}:null,metrics) } catch { /* The reservation still suppresses a retry. */ }
      return reply(results(p,choices,choices?'ai':'fallback'))
    } catch (error) {
      const code = error instanceof Error ? error.message : ''
      if (code==='UNAUTHORIZED') return reply({error:'signInRequired'},401)
      if (code==='FORBIDDEN') return reply({error:'forbidden'},403)
      if (errors.has(code)) return reply({error:code==='INVALID_RECOMMENDATION_REQUEST'?'invalidOuting':code},400)
      return reply({error:'outingUnavailable'},503)
    }
  }
}
