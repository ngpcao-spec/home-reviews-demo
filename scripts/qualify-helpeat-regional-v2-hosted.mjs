import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'

const [action,volumeArg,directory,credentialFile,psql,caFile]=process.argv.slice(2)
assert(['stage','bench'].includes(action)&&['1000','5000'].includes(volumeArg)&&directory&&credentialFile)
const volume=Number(volumeArg)
const configuration=JSON.parse(await fs.readFile(credentialFile,'utf8'))
const project='jyymmmbzfdxyhocucarv'
assert.equal(configuration.project,project)
assert(configuration.worker.length>=32)
const root='https://'+project+'.supabase.co'
const origins={postgres:root+'/functions/v1/helpeat-regional-v2-postgres',storage:root+'/functions/v1/helpeat-regional-v2-storage',
  staging:root+'/functions/v1/helpeat-regional-v2-staging'}
const projectDir=path.join(directory,volumeArg)
const manifest=JSON.parse(await fs.readFile(path.join(projectDir,'manifest.json'),'utf8'))
const pins={1000:'a34226b0-c72b-4b78-a235-33f9d51c0bd3',5000:'84022d3c-c3ac-4a42-b1ab-f2b83f7211f8'}
assert.equal(manifest.publication.id,pins[volume])
const auth={authorization:'Bearer '+configuration.worker}

function windowOpen(){
  const now=new Date()
  const minute=now.getUTCHours()*60+now.getUTCMinutes()
  assert(minute<16*60+24||minute>=17*60+12,'protected_night_window')
}

const storageOnly=manifest.profile==='storage'
const previousUsd=storageOnly?6.51:6.39,maxUsd=10,egressUsd=0.09,reserveBytes=12_000_000
const ledgerFile=path.join(directory,'budget.json')
async function readLedger(){
  try{return JSON.parse(await fs.readFile(ledgerFile,'utf8'))}
  catch(error){if(error.code==='ENOENT')return {actual_or_reserved_bytes:0,max_projected_usd:previousUsd};throw error}
}
async function account(count,actual=0) {
  windowOpen()
  const ledger=await readLedger()
  const committed=ledger.actual_or_reserved_bytes+actual
  const forecast=previousUsd+(committed+count*reserveBytes)/1e9*egressUsd
  assert(forecast<=maxUsd,'forecast_exceeds_test_budget')
  ledger.actual_or_reserved_bytes=committed
  ledger.max_projected_usd=Math.max(ledger.max_projected_usd,forecast)
  await fs.writeFile(ledgerFile,JSON.stringify(ledger,null,2)+'\n')
}

async function storageStage(query,bytes){
  windowOpen()
  const response=await fetch(origins.staging+'?'+query,{method:'POST',redirect:'error',signal:AbortSignal.timeout(22000),
    headers:{...auth,...(bytes?{'content-type':'application/gzip','content-length':String(bytes.length)}:{})},body:bytes})
  if(!response.ok) {
    const error=await response.text()
    throw Error('Storage stage HTTP '+response.status+' '+(response.headers.get('sb-error-code')??'')+' '+error.slice(0,140))
  }
  return {status:response.status,result:await response.json()}
}

async function stage(){
  assert(psql&&caFile)
  await account(4)
  const opened=performance.now()
  const bucket=await storageStage('stage=bucket')
  assert.equal(bucket.result.private,true)
  const assets=[...new Map(manifest.chunks.map(c=>[c.asset.sha,c.asset])).values()]
  const oldManifest=process.env.HELPEAT_REGIONAL_PREVIOUS_STAGE
  const available=storageOnly&&oldManifest?new Set(JSON.parse(await fs.readFile(path.join(oldManifest,volumeArg,'manifest.json'),'utf8'))
    .chunks.map(chunk=>chunk.asset.sha)):new Set()
  const uploads=assets.filter(asset=>!available.has(asset.sha))
  const results=[]
  // Avoid simultaneous uploads of more than four immutable files.
  for(let start=0;start<uploads.length;start+=4){
    const observed=await Promise.all(uploads.slice(start,start+4).map(async asset=>{
      assert.match(asset.sha,/^[0-9a-f]{64}$/)
      const bytes=await fs.readFile(path.join(projectDir,'objects',asset.sha+'.gz'))
      assert.equal(bytes.length,asset.gzipBytes)
      const created=await storageStage('stage=asset&sha='+asset.sha,bytes)
      return {sha:asset.sha,bytes:bytes.length,status:created.status}
    }))
    results.push(...observed)
    if(Math.floor(start/24)!==Math.floor((start+4)/24)) console.log(JSON.stringify({volume,uploaded:results.length,total:uploads.length}))
  }
  windowOpen()
  const check=await fetch(root+'/storage/v1/object/public/helpeat-test-regional-v2/v2/'+assets[0].sha+'.gz',{
    redirect:'error',signal:AbortSignal.timeout(15000)})
  await check.body?.cancel()
  assert([400,401,403,404].includes(check.status),'public object is readable or did not reject deterministically')
  const upload_ms=performance.now()-opened
  const staged=performance.now()
  const certificate=path.resolve(caFile).split(path.sep).join('/').replaceAll("'","\\'")
  const conn='host=aws-0-ap-southeast-1.pooler.supabase.com port=5432 dbname=postgres '+
    'user=helpeat_qualification_loader.'+project+" sslmode=verify-full sslrootcert='"+certificate+"' connect_timeout=10"
  const child=spawn(psql,[conn,'--no-psqlrc','-v','ON_ERROR_STOP=1','-f',path.join(projectDir,'packed.sql')],{
    env:{...process.env,PGPASSWORD:configuration.databasePassword,PGCLIENTENCODING:'UTF8',PGAPPNAME:'Helpeat regional V2 manifest'},
    stdio:['ignore','pipe','pipe'],windowsHide:true})
  let detail=''
  child.stdout.on('data',x=>{detail+=x})
  child.stderr.on('data',x=>{detail+=x})
  const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve)})
  assert.equal(code,0,detail.slice(-1200))
  const result={volume,publication:manifest.publication.id,bucket_private:true,public_download_http:check.status,
    objects:assets.length,uploaded:results.filter(r=>r.status===201).length,reused:assets.length-results.filter(r=>r.status===201).length,
    gz_bytes:assets.reduce((s,a)=>s+a.gzipBytes,0),sql_fixture_bytes:(await fs.stat(path.join(projectDir,'packed.sql'))).size,
    upload_ms,seal_ms:performance.now()-staged,at:new Date().toISOString()}
  await account(0,result.gz_bytes)
  await fs.writeFile(path.join(directory,'stage-'+volume+'.json'),JSON.stringify(result,null,2)+'\n')
  console.log(JSON.stringify(result))
}

const search={party:2,locale:'vi',mode:'zone',zone:'Hồ Chí Minh',origin:null,seen:[],wish:'Nhà hàng ấm cúng',
  moment:'dinner',visitDateTime:'2026-12-22T19:00'}

async function hit(backend,cache,wish,reference,{baseline=false,anonymous=false}={}){
  windowOpen()
  const sent=new Date().toISOString()
  const at=performance.now()
  try {
    const response=await fetch(baseline?origins.staging:origins[backend],{method:'POST',redirect:'error',signal:AbortSignal.timeout(38000),
      headers:{'content-type':'application/json',...(anonymous?{}:auth)},body:JSON.stringify({volume,cache,search:wish,baseline})})
    const event=await response.json().catch(()=>null)
    const correct=response.status===200&&event?.publication===pins[volume]&&event?.provider_calls===0&&
      Array.isArray(event?.candidate_ids)&&event.candidate_ids.length<=20&&
      (!reference||event.prompt_sha256===reference.prompt_sha256&&event.visible_sha256===reference.visible_sha256&&
        event.eligible_count===reference.eligible_count&&JSON.stringify(event.candidate_ids)===JSON.stringify(reference.candidate_ids))
    return {sent,status:response.status,client_ms:performance.now()-at,request_id:response.headers.get('sb-request-id'),
      platform_code:response.headers.get('sb-error-code'),correct,event}
  }catch(error){return {sent,status:0,client_ms:performance.now()-at,network_error:error.name,correct:false,event:null}}
}

async function loadBench(){
  const dest=path.join(directory,'hosted-'+volume+'.json')
  try{return JSON.parse(await fs.readFile(dest,'utf8'))}
  catch(error){if(error.code!=='ENOENT') throw error;return {volume,publication:pins[volume],started:new Date().toISOString(),waves:[],controls:[],blocked:{}}}
}

async function bench(){
  assert((await fs.stat(path.join(directory,'stage-'+volume+'.json'))).isFile(),'Seal the private fragments first')
  if(volume===5000) assert((await fs.stat(path.join(directory,'hosted-1000.json'))).isFile(),'Run the 1,000 fixture first')
  const local=JSON.parse(await fs.readFile(path.join(directory,'local-'+volume+'.json'),'utf8'))
  assert(local.functional.every(r=>r.match))
  const reference=name=>local.functional.find(row=>row.name===name)?.versions[0]
  const data=await loadBench()
  const write=async()=>{
    const dest=path.join(directory,'hosted-'+volume+'.json')
    await fs.writeFile(dest+'.temp',JSON.stringify(data,null,2)+'\n')
    await fs.rename(dest+'.temp',dest)
  }
  const modes=volume===1000?['postgres','storage']:['storage','postgres']
  async function control(name,params,ref,flags){
    for(const backend of modes) {
      if(data.controls.some(c=>c.name===name&&c.backend===backend)) continue
      await account(1)
      const result=await hit(backend,'memory',params,ref,flags)
      await account(0,(result.event?.pg_bytes??0)+(result.event?.storage_bytes??0))
      data.controls.push({name,backend,result})
      await write()
      console.log(JSON.stringify({volume,control:name,backend,status:result.status,correct:result.correct,error:result.event?.error}))
      if(flags?.anonymous) assert.equal(result.status,401)
      else assert(result.correct,'Functional control failed on '+name+' '+backend+' status '+result.status)
    }
  }
  await control('auth refusée',search,null,{anonymous:true})
  if(!data.baseline) {
    await account(1)
    data.baseline=await hit('postgres','bypass',search,reference('ambiance'),{baseline:true})
    await account(0,(data.baseline.event?.pg_bytes??0)+(data.baseline.event?.storage_bytes??0))
    await write()
    assert(data.baseline.correct,'Hosted reader baseline differs from the local archive')
  }
  for(const width of [1,10,25,50]) {
    for(const backend of modes) {
      if(data.blocked[backend])continue
      const phases=width===1||width===10?['bypass','memory','memory-repeat']:['bypass','memory']
      for(const phase of phases) {
        if(data.waves.some(w=>w.width===width&&w.backend===backend&&w.phase===phase)) continue
        await account(width)
        const start=new Date().toISOString()
        const rows=await Promise.all(Array.from({length:width},()=>hit(backend,phase==='bypass'?phase:'memory',search,reference('ambiance'))))
        const failed=rows.filter(row=>!row.correct).length
        await account(0,rows.reduce((s,row)=>s+(row.event?.pg_bytes??0)+(row.event?.storage_bytes??0)+(row.event?.sql_calls?0:reserveBytes),0))
        data.waves.push({width,backend,phase,started:start,ended:new Date().toISOString(),failed,rows})
        if(failed) data.blocked[backend]={width,phase,failed}
        await write()
        console.log(JSON.stringify({volume,width,backend,phase,failed,statuses:rows.map(x=>x.status),
          errors:[...new Set(rows.map(x=>x.event?.error).filter(Boolean))]}))
        if(failed) break
        await delay(400)
      }
    }
  }
  if(!data.waves.some(w=>w.rows.some(x=>x.status===200&&!x.correct))) {
    await control('ambiance FR',{...search,locale:'fr',wish:'Restaurant chaleureux'},reference('ambiance FR'))
    await control('cuisine et ambiance',{...search,wish:'Hải sản tươi, không gian ấm cúng'},reference('cuisine et ambiance'))
    await control('GPS sur frontière',{...search,wish:'Tôm nướng',mode:'gps',zone:'',origin:{latitude:10.75,longitude:106.75}},reference('GPS sur frontière'))
    const first=reference('ambiance').candidate_ids[0]
    const place='qualification-'+(Number(first.split('-').at(-1))-1)
    await control('exclusions cumulatives',{...search,seen:[first],seenPlaceIds:[place]},reference('exclusions cumulatives'))
    await control('sans critère',{...search,wish:''},reference('sans critère'))
  }
  data.finished=new Date().toISOString()
  await write()
}

windowOpen()
await (action==='stage'?stage():bench())
