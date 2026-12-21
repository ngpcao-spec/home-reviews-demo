import {readFileSync,writeFileSync} from 'node:fs'

const [operation,input,output]=process.argv.slice(2)
const volumes=[249,1000,5000]
const widths=[1,10,25,50]
const wishes=['','Nhà hàng ấm cúng']
const blockedRefs=new Set(['ihuztjkblywzjdruusdj','olftkozksanvnzlsvwrp','eaoefvnpqymngiwiwuff',
  'kaijnkroiztjryahcdfy','jtiepqlakyyraimjiikw'])
const isUuid=id=>typeof id==='string'&&/^[0-9a-f-]{36}$/i.test(id)
const states=['idle','preparing']
const rounds=(width,state)=>width===1?(state==='preparing'?5:30):3
const estimate=35_000_000_000
const plan={region:'ap-southeast-1',volumes,widths,wishes,states,
  attempts:volumes.length*wishes.length*states.reduce((n,state)=>n+widths.reduce((sum,width)=>sum+width*rounds(width,state),0),0),
  preview_jobs_per_volume:wishes.length*widths.reduce((sum,width)=>sum+rounds(width,'preparing'),0),
  transfer_envelope_bytes:estimate,provider_calls:0}

function save(path,data) {
  writeFileSync(path,JSON.stringify(data,null,2)+'\n')
}

function summarize(values) {
  const sorted=[...values].sort((a,b)=>a-b)
  return {n:sorted.length,median:sorted.length?(sorted[Math.floor(sorted.length/2)]+sorted[Math.floor((sorted.length-1)/2)])/2:null,
    p95:sorted[Math.ceil(sorted.length*.95)-1]??null,max:sorted.at(-1)??null}
}

function hasEdgeWindow(value) {
  return Number.isFinite(value?.edge_started_at_ms)&&Number.isFinite(value?.edge_finished_at_ms)&&
    value.edge_finished_at_ms>=value.edge_started_at_ms
}

function preparationOverlap(search,worker) {
  if(!hasEdgeWindow(search)||!hasEdgeWindow(worker)||worker.claimed===0) return 0
  return Math.max(0,Math.min(search.edge_finished_at_ms,worker.edge_finished_at_ms)-
    Math.max(search.edge_started_at_ms,worker.edge_started_at_ms))
}

function scopedTarget(project) {
  if(typeof project!=='string'||!/^[a-z]{20}$/.test(project)||blockedRefs.has(project)||
    process.env.HELPEAT_OUTING_ISOLATED_PROJECT_REF!==project) {
    throw Error('Use the separately provisioned qualification project')
  }
  const token=process.env.HELPEAT_OUTING_DAILY_WORKER_TOKEN
  if(!token||token.length<32) throw Error('Set the protected isolated worker token')
  return {endpoint:'https://'+project+'.supabase.co/functions/v1/helpeat-outing-national-prepare',token}
}

async function run(manifest) {
  const {endpoint,token}=scopedTarget(manifest.project_ref)
  const selected=manifest.fixtures?.map(fixture=>fixture.volume)
  if(!selected?.length||JSON.stringify(selected)!==JSON.stringify(volumes.filter(volume=>selected.includes(volume)))||
    !manifest.fixtures.every(x=>isUuid(x.active)&&isUuid(x.preview)&&x.active!==x.preview)) {
    throw Error('Use one or more planned volumes, each with an active release and a distinct sealed preview')
  }
  const isoDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',
    year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()+24*60*60_000))
  let reservedBytes=0
  const rows=[]
  const prompts=new Map()
  const partialBudget=Math.floor(estimate*selected.length/volumes.length)
  const writeResults=()=>save(output,{...plan,volumes:selected,attempts:plan.attempts*selected.length/volumes.length,
    transfer_envelope_bytes:partialBudget,probes_reserved_transfer_bytes:reservedBytes,rows})
  const invoke=async payload=>{
    const started=performance.now()
    try {
      const reply=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(120_000),
        headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(payload)})
      if(!reply.ok) return {ok:false,code:reply.status,client_ms:performance.now()-started}
      const data=await reply.json()
      return {ok:true,client_ms:performance.now()-started,data}
    } catch {
      return {ok:false,code:'transport',client_ms:performance.now()-started}
    }
  }
  for(const fixture of manifest.fixtures) {
    for(const state of plan.states) {
      for(const wish of wishes) {
        const key=JSON.stringify([fixture.volume,wish])
        for(const width of widths) {
          const samples=[]
          const preparation=[]
          for(let i=0;i<rounds(width,state);i++) {
            reservedBytes+=width*9_400_000
            if(reservedBytes>partialBudget) throw Error('The planned transfer envelope was exceeded')
            const work=state==='preparing'?invoke({mode:'probe-prepare',release:fixture.preview,limit:8,bytes:1_400_000}):Promise.resolve(null)
            const searches=Promise.all(Array.from({length:width},()=>invoke({mode:'probe',release:fixture.active,
              search:{party:2,locale:'vi',mode:'zone',zone:'Hồ Chí Minh',origin:null,seen:[],wish,
                moment:'dinner',visitDateTime:isoDate+'T19:00'}})))
            const [responses,worker]=await Promise.all([searches,work])
            if(worker?.ok&&(!hasEdgeWindow(worker.data)||!Number.isSafeInteger(worker.data.claimed))) {
              throw Error('Missing Edge preparation timing in qualification')
            }
            if(worker) preparation.push({ok:worker.ok,code:worker.code,client_ms:worker.client_ms,...worker.data})
            for(const response of responses) {
              if(response.ok&&(response.data.publication!==fixture.active||response.data.provider_calls!==0||
                !/^[0-9a-f]{64}$/.test(response.data.prompt_sha256??'')||!hasEdgeWindow(response.data))) {
                throw Error('Unexpected publication or provider usage in qualification')
              }
              if(response.ok&&!prompts.has(key)) prompts.set(key,response.data.prompt_sha256)
              if(response.ok&&response.data.prompt_sha256!==prompts.get(key)) throw Error('The same request produced a different prompt')
              samples.push({...response,edge_preparation_overlap_ms:preparationOverlap(response.data,worker?.data)})
            }
          }
          const successful=samples.filter(sample=>sample.ok)
          rows.push({volume:fixture.volume,state,wish,width,attempts:samples.length,
            failures:samples.length-successful.length,overlapping:samples.filter(x=>x.edge_preparation_overlap_ms>0).length,
            client_ms:summarize(successful.map(x=>x.client_ms)),
            edge_ms:summarize(successful.map(x=>x.data.total_ms)),
            catalogue_bytes:successful.reduce((total,x)=>total+(x.data.catalogue?.bytes??0),0),preparation,samples})
          writeResults()
        }
      }
    }
  }
}

if(operation==='--plan'&&input&&!output) save(input,plan)
else if(operation==='--run'&&input&&output) await run(JSON.parse(readFileSync(input,'utf8')))
else throw Error('Use --plan <output.json> or --run <isolated-fixtures.json> <output.json>')
