import { prepare, providerRequest, readSearch, results, searchIdentity, validatedChoices, version, type Catalogue, type V12InputFormat } from './restaurant-light-v12.ts'
import type { CatalogueRead } from './restaurant-light-v12-catalogue.ts'
import type { OutingPublicationRequest, PreparedOutingPublication } from './restaurant-light-v12-fast-read.ts'
import { lightV12DCache } from './restaurant-light-v12-d.ts'
import { lightV12ECache } from './restaurant-light-v12-e.ts'

type Audience = {kind:'home'; organization:string} | {kind:'helpeat'}
type Identity = {user:string; scope:string; organization:string | null}
type Options = {
  authorize:(request:Request,audience:Audience)=>Promise<Identity>
  listZones?:(locale:'vi'|'fr')=>Promise<string[] | null>
  catalogue:(organization:string|null,locale:string,record?: (read:CatalogueRead)=>void)=>Promise<Catalogue>
  preparePublicOuting?:(search:ReturnType<typeof readSearch>,visitClock:()=>Date,request:OutingPublicationRequest,
    record?:(read:CatalogueRead)=>void)=>Promise<PreparedOutingPublication>
  reserve?:(user:string,hash:string)=>Promise<{state:string; id?:string; result?:unknown}>
  finish?:(id:string,result:unknown,metrics:Record<string,unknown>)=>Promise<void>
  recordSearch?:(user:string,search:Record<string,unknown>)=>Promise<void>
  providerKey?:()=>string
  model?:'sol'|'terra'
  channel?:'test'
  cacheVersion?:string
  testInputFormat?:V12InputFormat
  testConciseReason?:boolean
  testCatalogueV14?:boolean
  testSpecialtyD?:boolean
  testCriteriaE?:boolean
  publicHelpeat?:boolean
  publicSpecialtyD?:boolean
  publicCriteriaE?:boolean
  continueLegacyOutings?:boolean
  recordTiming?:(value:Record<string,unknown>)=>void
  prices?:{input:number; cached:number; output:number}
  http?: typeof fetch
  now?:()=>Date
  origin?:string
}
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const errors = new Set(['invalidOuting','outingChooseZone','outingGpsUnavailable','invalidOutingTime','INVALID_RECOMMENDATION_REQUEST'])

async function readBody(request:Request, limit:number) {
  const reader = request.body?.getReader()
  if (!reader) throw Error('invalidOuting')
  let size = 0, content = ''
  const decoder = new TextDecoder()
  try {
    for (;;) {
      const {done,value} = await reader.read()
      if (done) return JSON.parse(content+decoder.decode())
      size += value.byteLength
      if (size > limit) { await reader.cancel(); throw Error('invalidOuting') }
      content += decoder.decode(value,{stream:true})
    }
  } catch { throw Error('invalidOuting') }
  finally { reader.releaseLock() }
}

export function restaurantV12Handler(options: Options) {
  const http = options.http ?? fetch
  const now = options.now ?? (()=>new Date())
  const v14 = options.publicHelpeat === true || options.channel === 'test' && options.testCatalogueV14 === true
  const specialtyD = v14 && (options.publicHelpeat ? options.publicSpecialtyD===true
    : options.channel==='test' && options.testSpecialtyD===true)
  const criteriaE = specialtyD && (options.publicHelpeat ? options.publicCriteriaE===true
    : options.channel==='test' && options.testCriteriaE===true)
  const publicE = options.publicHelpeat === true && criteriaE
  const format = v14 ? 'compact_v1' : options.channel === 'test' ? options.testInputFormat : undefined
  const conciseReason = options.channel === 'test' && options.testConciseReason === true
  const cacheVersion = [options.cacheVersion, format === 'compact_v1' ? format : null,
    v14 ? criteriaE ? lightV12ECache : specialtyD ? lightV12DCache : 'menu-v14-c-3' : null].filter(Boolean).join(':')
  const headers = {'Access-Control-Allow-Origin':options.origin ?? 'https://ngpcao-spec.github.io',
    'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization,apikey,x-client-info,content-type',
    'Cache-Control':'no-store','Vary':'Origin',
    ...(options.publicHelpeat ? {'X-Helpeat-Channel':'public'} : {}),
    ...(cacheVersion ? {'X-Helpeat-Cache-Version':cacheVersion} : {})}
  const reply = (data:unknown,status=200)=>Response.json(data,{status,headers})

  return async (request:Request) => {
    if (request.headers.has('origin') && request.headers.get('origin') !== headers['Access-Control-Allow-Origin']) {
      return reply({error:'forbidden'},403)
    }
    if (request.method === 'OPTIONS') return new Response(null,{status:204,headers})
    if (request.method !== 'POST') return reply({error:'invalidOuting'},405)
    const startedSearch = performance.now()
    const received = now()
    const trace = options.publicHelpeat ? crypto.randomUUID() : null
    const stages: Record<string,number> = {}
    let catalogueRead: CatalogueRead | null = null
    let visit: string | null = null
    const elapsed = (started:number) => Math.round(performance.now()-started)
    const stage = (key:string,started:number) => { if (trace) stages[key] = elapsed(started) }
    let audit: {identity:Identity; candidates:string[]; reportCount:number; run:string|null; sentToAi:boolean} | null = null
    const record = async (source:string, returned:string[], error:string|null, metrics?:Record<string,unknown>) => {
      if (!audit || !options.recordSearch) return
      const {identity,candidates,reportCount,run,sentToAi} = audit
      const event = {version,scope:identity.organization ? 'home' : 'helpeat',source,cache_hit:source==='cache',
        ...(options.channel ? {channel:options.channel} : {}),
        ...(!identity.organization && cacheVersion ? {cache_version:cacheVersion} : {}),
        duration_ms:elapsed(startedSearch),candidate_count:candidates.length,candidate_ids:candidates,
        report_count:reportCount,recommended_ids:returned,run_id:run,sent_to_ai:sentToAi,error,metrics:metrics??null}
      const usage = sentToAi ? {
        input_tokens:metrics?.input_tokens??null,output_tokens:metrics?.output_tokens??null,
        reasoning_tokens:metrics?.reasoning_tokens??null,estimated_usd:metrics?.estimated_usd??null,
      } : {input_tokens:0,output_tokens:0,reasoning_tokens:0,estimated_usd:0}
      const diagnostics = trace ? {trace_id:trace,visit_datetime:visit,catalogue_read:catalogueRead,
        stages:{ai_ms:0,...stages},usage} : {}
      const loggingStarted = performance.now()
      let auditStored = false
      try { await options.recordSearch(identity.user,{...event,...diagnostics});auditStored=true }
      catch { console.error('restaurant_light_v12_search_audit_unavailable', JSON.stringify(event)) }
      if (trace) {
        const completed = {...diagnostics,event:'helpeat_light_v12_timing',cache_hit:source==='cache',
          candidate_count:candidates.length,source,audit_stored:auditStored,
          audit_write_ms:elapsed(loggingStarted),total_ms:elapsed(startedSearch)}
        if (options.recordTiming) options.recordTiming(completed)
        else console.info(JSON.stringify(completed))
      }
    }
    try {
      const raw = await readBody(request,publicE ? 65_536 : 16_384)
      if (!raw || !['home','helpeat'].includes(raw?.client)
        || raw.client==='home' && (typeof raw.organization!=='string' || !uuid.test(raw.organization))) throw Error('invalidOuting')
      if (options.publicHelpeat && raw.client!=='helpeat') throw Error('FORBIDDEN')
      const authStarted = performance.now()
      const identity = await options.authorize(request,raw.client==='home' ? {kind:'home',organization:raw.organization} : {kind:'helpeat'})
      stage('auth_ms',authStarted)
      if (raw.action === 'access') return reply({version})
      if (raw.action === 'zones') {
        const publishedZones = await options.listZones?.(raw.locale==='fr'?'fr':'vi')
        if (publishedZones) return reply({version,zones:publishedZones.sort()})
        const catalog = await options.catalogue(identity.organization,raw.locale==='fr'?'fr':'vi')
        const zones = [...new Set(catalog.restaurants.flatMap(x=>(x.zones ?? []).filter(Boolean)))].sort()
        return reply({version,zones})
      }
      audit = {identity,candidates:[],reportCount:0,run:null,sentToAi:false}
      if (raw.action !== undefined && raw.action !== 'search') throw Error('invalidOuting')
      const search = readSearch(raw,v14 && raw.client==='helpeat',publicE)
      const visitClock = () => search.visitDateTime ? received : now()
      const recordCatalogue = trace ? (read:CatalogueRead)=>{catalogueRead=read} : undefined
      let p:ReturnType<typeof prepare>
      let frozen:PreparedOutingPublication|undefined
      const pin = publicE ? raw.cataloguePublication : undefined
      const continuing = search.seen.length>0 || Boolean(search.seenPlaceIds?.length)
      if (pin!==undefined && (typeof pin!=='string' || !uuid.test(pin) || !continuing)) throw Error('invalidOuting')
      // Pages saved before the Storage cutover have exclusions but no publication ID.
      const legacyContinuation = options.continueLegacyOutings && continuing && !pin
      if (publicE && !identity.organization && options.preparePublicOuting && !legacyContinuation) {
        if (continuing && !pin) throw Error('outingRefreshResults')
        frozen = await options.preparePublicOuting(search,visitClock,{pin:pin?.toLowerCase()??null,received},read=>{
          recordCatalogue?.(read)
          if (trace && read.selection_ms!==undefined) stages.preselection_ms=Math.round(read.selection_ms)
        })
        p = frozen.prepared
      } else {
        if (pin) throw Error('outingRefreshResults')
        const catalogue = await options.catalogue(identity.organization,search.locale,recordCatalogue)
        const preparationStarted = performance.now()
        p = prepare(catalogue,search,visitClock(),raw.client,v14?'menu_v14':'legacy',{refined:v14,specialtyD,criteriaE})
        stage('preselection_ms',preparationStarted)
      }
      visit = p.visit.display
      audit.candidates = p.candidates.map(c=>c.card.id)
      audit.reportCount = p.candidates.filter(c=>c.input.report).length
      const respond = async (choices:ReturnType<typeof validatedChoices>,source:string,error:string|null=null,
        metrics?:Record<string,unknown>) => {
        const payload = results(p,choices,source,publicE)
        await frozen?.verify()
        if (publicE && !p.candidates.length) payload.more = false
        await record(source,[...payload.main,...payload.alternatives].map(x=>x.id),error,metrics)
        return reply(frozen?{...payload,cataloguePublication:frozen.publication}:payload)
      }
      if (!p.candidates.length) return await respond(null,'presel',p.unresolved?'unsupported_mandatory_criterion':null)
      const key = options.providerKey?.()
      if (!key || !options.reserve || !options.finish) return await respond(null,'presel','ai_disabled')
      const promptStarted = performance.now()
      const input = providerRequest(p,options.model,format,conciseReason)
      stage('prompt_ms',promptStarted)
      const cacheScope = !identity.organization && cacheVersion
        ? identity.scope+':'+cacheVersion : identity.scope
      const cacheStarted = performance.now()
      const publicationScope = frozen
        ? [cacheScope,'daily',frozen.publication,frozen.availabilityStamp].join(':') : cacheScope
      const attempt = await options.reserve(identity.user,await searchIdentity(p,publicationScope,input,format))
      stage('cache_ms',cacheStarted)
      audit.run = attempt.id ?? null
      if (attempt.state === 'ok') {
        const choices = validatedChoices(attempt.result,p)
        return await respond(choices,choices?'cache':'fallback',choices?null:'invalid_cache')
      }
      if (attempt.state !== 'reserved' || !attempt.id) {
        return await respond(null,attempt.state==='pending'?'pending':'fallback','reservation_'+attempt.state)
      }
      audit.sentToAi = true
      const started = performance.now()
      let provider
      let choices: ReturnType<typeof validatedChoices> = null
      let errorCode: string | null = null
      const signal = AbortSignal.timeout(raw.client==='helpeat' ? 90_000 : 45_000)
      try {
        const response = await http('https://api.openai.com/v1/responses',{method:'POST',redirect:'error',signal,
          headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(input)})
        if (!response.ok) throw Error('provider_http')
        provider = await response.json()
        if (provider.status!=='completed' || provider.model!==input.model || !Array.isArray(provider.output)) throw Error('provider_incomplete')
        const content = provider.output.flatMap((item:{content?:unknown[]})=>Array.isArray(item.content)?item.content:[])
          .find((item:{type?:string; text?:string})=>item?.type==='output_text')?.text
        choices = validatedChoices(JSON.parse(content ?? ''),p)
        if (!choices) throw Error('provider_output')
      } catch (error) {
        errorCode = signal.aborted ? 'provider_timeout'
          : error instanceof Error && /^provider_/.test(error.message) ? error.message : 'provider_error'
      }
      stage('ai_ms',started)
      const usage = provider?.usage ?? {}
      const count = (x:unknown):number|null => typeof x==='number' && Number.isInteger(x) && x>=0 ? x : null
      const inputTokens = count(usage.input_tokens), outputTokens = count(usage.output_tokens)
      const details = usage.input_tokens_details
      const cached = Math.min(inputTokens ?? 0,count(details?.cached_tokens) ?? 0)
      const writeBreakdown = details?.cache_write_tokens_details
      const written30m = Math.min((inputTokens ?? 0)-cached,
        count(writeBreakdown?.ttl_30m_tokens) ?? count(details?.cache_write_tokens) ?? 0)
      const written12h = Math.min((inputTokens ?? 0)-cached-written30m,count(writeBreakdown?.ttl_12h_tokens) ?? 0)
      const cost = options.prices && inputTokens!==null && outputTokens!==null
        ? ((inputTokens-cached-written30m-written12h)*options.prices.input+cached*options.prices.cached
          +written30m*options.prices.input*1.25+written12h*options.prices.input*2.5+outputTokens*options.prices.output)/1e6 : null
      const metrics = {version,model:input.model,effort:input.reasoning.effort,input_tokens:inputTokens,output_tokens:outputTokens,
        reasoning_tokens:count(usage.output_tokens_details?.reasoning_tokens),cached_input_tokens:cached,
        cache_write_30m_tokens:written30m,cache_write_12h_tokens:written12h,estimated_usd:cost,
        duration_ms:Math.round(performance.now()-started),candidates:p.candidates.length,results:choices?.length??0,error:errorCode}
      const writingStarted = performance.now()
      try { await options.finish(attempt.id,choices?{choices}:null,metrics) }
      catch { errorCode ??= 'cache_write_failed' }
      stage('result_write_ms',writingStarted)
      return await respond(choices,choices?'ai':'fallback',errorCode,metrics)
    } catch (error) {
      const code = error instanceof Error ? error.message : ''
      if (code==='UNAUTHORIZED') return reply({error:'signInRequired'},401)
      if (code==='FORBIDDEN') return reply({error:'forbidden'},403)
      if (code==='outingRefreshResults') {
        await record('error',[],code)
        return reply({error:code},409)
      }
      if (errors.has(code)) {
        await record('error',[],code)
        return reply({error:code==='INVALID_RECOMMENDATION_REQUEST'?'invalidOuting':code},400)
      }
      await record('error',[],'outingUnavailable')
      return reply({error:'outingUnavailable'},503)
    }
  }
}
