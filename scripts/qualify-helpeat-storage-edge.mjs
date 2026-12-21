import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'

const [directory,credentialFile,referenceDir,volumeArg,widthArg,label,warmupArg='0']=process.argv.slice(2)
const volume=Number(volumeArg),width=Number(widthArg),warmup=Number(warmupArg)
assert(directory&&credentialFile&&referenceDir&&[1000,5000].includes(volume)&&[1,10,25,50].includes(width))
assert(/^(cold|warm|bypass|controls)(-[a-z0-9]+)?$/.test(label??''))
assert(!label.startsWith('bypass')||width===1,'Bypass is a solo diagnostic only')
assert(!label.startsWith('controls')||width===1)
assert(Number.isInteger(warmup)&&warmup>=0&&warmup<=width&&(warmup===0||label.startsWith('warm')))

const readJson=async file=>JSON.parse(await fs.readFile(file,'utf8'))
const target='jyymmmbzfdxyhocucarv'
const config=await readJson(credentialFile)
assert.equal(config.project,target)
assert(config.worker.length>=32)
const url='https://'+target+'.supabase.co/functions/v1/helpeat-storage-edge-qualification'
const staged=await readJson(path.join(directory,'stage-'+volume+'.json'))
assert(staged.bucket_private&&[400,401,403,404].includes(staged.public_download_http))
const previous=await readJson(path.join(referenceDir,'local-'+volume+'.json'))
assert(previous.functional.every(row=>row.match))
const reference=name=>previous.functional.find(x=>x.name===name).versions[0]
const output=path.join(directory,'edge-'+volume+'-'+width+'-'+label+'.json')
assert(await fs.stat(output).then(()=>false,error=>error.code==='ENOENT'),'Trial already recorded')

const opening={party:2,locale:'vi',mode:'zone',zone:'Hồ Chí Minh',origin:null,seen:[],wish:'Nhà hàng ấm cúng',
  moment:'dinner',visitDateTime:'2026-12-22T19:00'}
const first=reference('ambiance').candidate_ids[0]
const cases=[['ambiance',{}],['ambiance FR',{locale:'fr',wish:'Restaurant chaleureux'}],['spécialiste',{wish:'Hải sản tươi'}],
  ['plat avec références V14',{wish:'Tôm nướng'}],['cuisine et ambiance',{wish:'Hải sản tươi, không gian ấm cúng'}],
  ['GPS sur frontière',{mode:'gps',zone:'',origin:{latitude:10.75,longitude:106.75},wish:'Tôm nướng'}],['sans critère',{wish:''}],
  ['exclusions cumulatives',{seen:[first],seenPlaceIds:['qualification-'+(Number(first.split('-').at(-1))-1)]}]]
const mode=label.startsWith('bypass')?'bypass':'memory'

const ledgerFile=path.join(directory,'budget.json')
const budget=10,baseUsd=6.51,reserveOtherUsd=.05,unit=.09,reservePerCall=12_000_000
const readLedger=()=>readJson(ledgerFile)
const writeLedger=async ledger=>{
  await fs.writeFile(ledgerFile+'.next',JSON.stringify(ledger,null,2)+'\n')
  await fs.rename(ledgerFile+'.next',ledgerFile)
}
const windowOpen=()=>{
  const now=new Date()
  const minute=now.getUTCHours()*60+now.getUTCMinutes()
  assert(minute<16*60+24||minute>=17*60+12,'protected_night_window')
  assert(now<new Date('2026-12-24T14:37:00Z'),'qualification_budget_window_expired')
}

async function hit([name,overrides],anonymous=false){
  windowOpen()
  const expected=reference(name)
  const at=performance.now(),sent=new Date().toISOString()
  try {
    const response=await fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
      headers:{'content-type':'application/json',...(!anonymous?{authorization:'Bearer '+config.worker}:{})},
      body:JSON.stringify({volume,cache:mode,search:{...opening,...overrides}})})
    const event=await response.json().catch(()=>null)
    const correct=anonymous?response.status===401:response.status===200&&event?.publication===staged.publication&&event?.provider_calls===0
      &&event?.prompt_sha256===expected.prompt_sha256&&event?.visible_sha256===expected.visible_sha256
      &&event?.eligible_count===expected.eligible_count&&JSON.stringify(event?.candidate_ids)===JSON.stringify(expected.candidate_ids)
    return {name:anonymous?'auth refusée':name,sent,status:response.status,client_ms:performance.now()-at,
      request_id:response.headers.get('sb-request-id'),platform_code:response.headers.get('sb-error-code'),correct,event}
  } catch(error) {return {name,sent,status:0,client_ms:performance.now()-at,network_error:error.name,correct:false,event:null}}
}

windowOpen()
const ledger=await readLedger()
const count=label.startsWith('controls')?cases.length+1:width+warmup
const reserve=count*reservePerCall
const spend=ledger.actual_or_reserved_bytes+reserve
const forecast=baseUsd+reserveOtherUsd+spend/1e9*unit
assert(forecast<=budget,'forecast_exceeds_test_budget')
await writeLedger({...ledger,actual_or_reserved_bytes:spend,max_projected_usd:Math.max(ledger.max_projected_usd,forecast)})
const started=new Date().toISOString()
const rows=[]
const priming=await Promise.all(Array.from({length:warmup},()=>hit(cases[0])))
if(label.startsWith('controls')) {
  rows.push(await hit(cases[0],true))
  if(rows[0].correct) for(const scenario of cases){
    const row=await hit(scenario)
    rows.push(row)
    if(!row.correct) break
  }
} else if(priming.every(row=>row.correct)) rows.push(...await Promise.all(Array.from({length:width},()=>hit(cases[0]))))
const failed=rows.filter(r=>!r.correct).length+priming.filter(r=>!r.correct).length
const boots=[...new Set(rows.map(r=>r.event?.boot).filter(Boolean))]
const fresh=rows.filter(r=>r.correct&&r.event?.ordinal===1&&r.event.cached_before===0).length
const warm=rows.filter(r=>r.correct&&r.event?.cached_before>0&&r.event?.cache_hits>0).length
const result={started,ended:new Date().toISOString(),volume,width,label,mode,failed,boots,fresh,warm,priming,rows}
await fs.writeFile(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'})
const actual=[...priming,...rows].reduce((sum,r)=>sum+(r.event?.sql_calls?(r.event.storage_bytes??0)+(r.event.pg_bytes??0):r.status===401?0:reservePerCall),0)
await writeLedger({...ledger,actual_or_reserved_bytes:ledger.actual_or_reserved_bytes+actual,
  max_projected_usd:Math.max(ledger.max_projected_usd,forecast)})
console.log(JSON.stringify({...result,priming:priming.length,rows:undefined,statuses:rows.reduce((groups,r)=>(groups[r.status]=(groups[r.status]??0)+1,groups),{}),
  errors:[...new Set(rows.filter(r=>!r.correct).map(r=>r.event?.error??r.platform_code??(r.status===200?'mismatch':r.network_error)))],forecast}))
assert.equal(failed,0,'Qualification wave failed')
if(label.startsWith('cold')) assert(fresh>0,'No fresh worker observed')
if(label.startsWith('warm')) assert(warm>0,'No warm worker observed')
