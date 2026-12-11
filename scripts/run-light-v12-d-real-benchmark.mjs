import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [directory, task, template] = process.argv.slice(2)
assert.ok(directory && ['setup','campaign'].includes(task))
const path = name=>join(directory,name)
const read = name=>JSON.parse(readFileSync(path(name),'utf8'))
const write = (name,data)=>writeFileSync(path(name),JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600})
const sha = value=>createHash('sha256').update(value).digest('hex')
const endpoint = 'helpeat-qual-20261127'
const budget = 500_000 // Millionths of a US dollar.
const prices = {input:1,cached:0.05,write30m:1.25,write12h:2.5,output:5}
const manifest = read('manifest.json')
const variantE = manifest.protocol==='light-v12-de'
assert.equal(manifest.model,'gpt-6.1-terra')
assert.equal(manifest.reasoning,'medium')
assert.deepEqual(manifest.cases.map(row=>row.wish),variantE
  ? ['Nhà hàng ấm cúng','Nhà hàng yên tĩnh','Hải sản tươi, không gian ấm cúng','Tôm nướng, nhà hàng yên tĩnh','']
  : ['Hải sản tươi','Tôm nướng','Pizza','Nhà hàng chay','Nhà hàng yên tĩnh'])
const cases = manifest.cases.flatMap(row=>row.order.map(variant=>{
  const t = row.variants.find(test=>test.variant===variant)
  const body = readFileSync(path(t.filename),'utf8')
  assert.equal(sha(body),t.request_sha256)
  const request = JSON.parse(body)
  assert.equal(request.service_tier,'default')
  assert.equal(request.model,manifest.model)
  assert.equal(request.reasoning.effort,manifest.reasoning)
  assert.ok(!request.prompt_cache_options || request.prompt_cache_options.ttl==='30m')
  assert.ok(!request.prompt_cache_retention)
  assert.equal(request.max_output_tokens,t.output_tokens_max)
  assert.equal(request.store,false)
  assert.ok(t.candidates.length>0 && t.candidates.length<=20)
  // Allow for tokenizer framing and reserve the full output limit. Assume
  // every input token is charged at the 30-minute write rate in this bound.
  const inputBound = Math.ceil(t.input_tokens_estimated*1.15)+600
  return {...t,id:`${row.pair}-${variant}`,body,inputBound,
    reserve:Math.ceil(inputBound*prices.write30m+t.output_tokens_max*prices.output)}
}))
assert.equal(new Set(cases.map(t=>t.id)).size,10)
const maximum = cases.reduce((sum,t)=>sum+t.reserve,0)
assert.ok(maximum<=budget,`Forecast ${maximum/1e6} USD exceeds the authorized budget`)

if (task==='setup') {
  assert.ok(template && !existsSync(path('access.json')))
  const source = readFileSync(template,'utf8')
  const tokens = Object.fromEntries(['check',...cases.map(t=>t.id)].map(id=>[id,randomBytes(32).toString('hex')]))
  const expires = Date.now()+25*60*1000
  const config = { check:sha(tokens.check),expires,maximumBytes:Math.max(...cases.map(t=>t.request_bytes)),
    cases:Object.fromEntries(cases.map(t=>[t.id,{token:sha(tokens[t.id]),body:t.request_sha256}])) }
  mkdirSync(path('receipts'))
  write('access.json',{endpoint,expires,tokens})
  write('budget.json',{budget_usd:budget/1e6,reserved_usd:maximum/1e6,model:manifest.model,prices,
    cases:cases.map(({id,inputBound,reserve})=>({id,input_tokens_bound:inputBound,reserved_usd:reserve/1e6}))})
  writeFileSync(path('test-adapter.mjs'),'const CONFIG = '+JSON.stringify(config)+'\n'+source,{flag:'wx'})
  console.log(JSON.stringify({ready:cases.length,reserved_usd:maximum/1e6,expires_at:new Date(expires).toISOString()}))
  process.exit(0)
}

const access = read('access.json')
assert.equal(access.endpoint,endpoint)
assert.ok(Date.now()<access.expires)
assert.ok(cases.every(t=>!existsSync(path(`receipts/${t.id}.started`))), 'An attempt already exists for this campaign')
const url = 'https://ihuztjkblywzjdruusdj.supabase.co/functions/v1/'+endpoint
const send = (id,token,body,ms)=>fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(ms),body,
  headers:{'Content-Type':'application/json','x-benchmark-case':id,'x-benchmark-token':token}})
assert.equal((await send('check','0'.repeat(64),'{}',10000)).status,410)
const check = await send('check',access.tokens.check,'{}',10000)
assert.equal(check.status,200)
assert.deepEqual(await check.json(),{configured:true,cases:10})
assert.equal((await send(cases[0].id,access.tokens[cases[0].id],'{}',10000)).status,400)

function cost(usage) {
  const input = usage?.input_tokens, output = usage?.output_tokens
  if (![input,output].every(n=>Number.isSafeInteger(n)&&n>=0)) return null
  const details = usage.input_tokens_details ?? {}
  const cache = details.cache_write_tokens_details ?? {}
  const cached = Math.min(input,details.cached_tokens ?? 0)
  const written12 = Math.min(input-cached,cache.ttl_12h_tokens ?? 0)
  const written30 = Math.min(input-cached-written12,cache.ttl_30m_tokens ?? details.cache_write_tokens ?? 0)
  const value = (input-cached-written12-written30)*prices.input+cached*prices.cached
    +written30*prices.write30m+written12*prices.write12h+output*prices.output
  assert.ok(Number.isFinite(value) && value>=0)
  return value
}

let accounted = 0
for (const t of cases) {
  assert.ok(Date.now()<access.expires)
  assert.ok(accounted+t.reserve<=budget,`Budget check refused ${t.id}`)
  writeFileSync(path(`receipts/${t.id}.started`),new Date().toISOString(),{flag:'wx'})
  const start = performance.now()
  let value, httpStatus
  try {
    const response = await send(t.id,access.tokens[t.id],t.body,112000)
    httpStatus = response.status
    value = await response.json()
  } catch(error) {
    value = {error:error?.name==='TimeoutError'?'client_timeout':'transport_uncertain'}
  }
  const clientMs = Math.round(performance.now()-start)
  const estimated = cost(value.usage)
  const before = accounted
  accounted+=Math.ceil(estimated ?? t.reserve)
  write(`receipts/${t.id}.json`,{...value,id:t.id,http_status:httpStatus??null,client_ms:clientMs,
    estimated_usd:estimated===null?null:estimated/1e6,accounted_before_usd:before/1e6,
    checked_upper_usd:(before+t.reserve)/1e6,accounted_after_usd:accounted/1e6})
  console.log(JSON.stringify({id:t.id,http:httpStatus??null,provider:value.provider_status??null,status:value.status??null,
    ai_ms:value.ai_ms??null,input:value.usage?.input_tokens??null,output:value.usage?.output_tokens??null,
    estimated_usd:estimated===null?null:estimated/1e6,accounted_after_usd:accounted/1e6,error:value.error??value.error_code??null}))
  if ([401,403,429].includes(value.provider_status) || httpStatus===410) break
}
