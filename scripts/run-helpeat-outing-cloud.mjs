import {spawn} from 'node:child_process'
import {setTimeout} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {nationalPgDriver} from './helpeat-outing-national.mjs'

const [mode,option]=process.argv.slice(2)
if(!['preview','nightly','nightly-storage'].includes(mode)||option&&option!=='--dry-run') {
  throw Error('Use preview, nightly or nightly-storage, optionally with --dry-run')
}
const preview=mode==='preview'
const withStorage=mode==='nightly-storage'

function event(name,fields={}) {
  console.log(JSON.stringify({event:name,mode,...fields}))
}

async function command(operation,release,budget) {
  const launcher=fileURLToPath(new URL('./helpeat-outing-national.mjs',import.meta.url))
  const args=[launcher,operation,...(release?[release]:[])]
  const budgetName=operation==='prepare-storage'?'HELPEAT_OUTING_STORAGE_BUDGET_MS':'HELPEAT_OUTING_PREPARE_BUDGET_MS'
  const env=budget?{...process.env,[budgetName]:String(budget)}:process.env
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,args,{env,stdio:['ignore','pipe','ignore']})
    let stdout=''
    child.stdout.setEncoding('utf8').on('data',chunk=>{stdout+=chunk})
    child.on('error',()=>reject(Error(operation+'_spawn_failed')))
    child.on('close',code=>{
      if(code!==0) return reject(Error(operation+'_failed'))
      try {resolve(JSON.parse(stdout.trim().split('\n').at(-1)))}
      catch {reject(Error(operation+'_invalid_result'))}
    })
  })
}

async function run() {
  if(option==='--dry-run') {
    event('helpeat_outing_cloud_plan',{region:'asia-southeast1',
      trigger_utc:preview?'15:00':'16:42',cutoff_utc:'16:46',pointer_utc:'17:00',storage:withStorage,paid_operations:0})
    return
  }
  const sourceUrl=process.env.HELPEAT_OUTING_SOURCE_DB
  const targetUrl=process.env.HELPEAT_OUTING_CATALOGUE_DB
  if(!sourceUrl||!targetUrl||!process.env.HELPEAT_OUTING_WORKER_URL||
    !process.env.HELPEAT_OUTING_DAILY_WORKER_TOKEN||!process.env.HELPEAT_OUTING_SOURCE_EPOCH) {
    throw Error('cloud_runner_environment_missing')
  }
  if(withStorage&&(!process.env.HELPEAT_OUTING_STORAGE_API||!process.env.HELPEAT_OUTING_STORAGE_BUCKET||
    !process.env.HELPEAT_OUTING_STORAGE_WRITER_KEY)) throw Error('cloud_storage_environment_missing')
  const {Client}=await nationalPgDriver()
  const source=new Client({connectionString:sourceUrl,application_name:'helpeat_outing_cloud_clock'})
  const target=new Client({connectionString:targetUrl,application_name:'helpeat_outing_cloud_runner'})
  let connectedSource=false,connectedTarget=false,release
  try {
    await source.connect()
    connectedSource=true
    const {rows:[clock]}=await source.query(`with t as (select statement_timestamp() at)
      select ((at at time zone 'Asia/Ho_Chi_Minh')::date+1)::text service_day,
      (extract(epoch from (at time zone 'Asia/Ho_Chi_Minh')::time)*1000)::float8 local_ms
      from t`)
    await source.end()
    connectedSource=false
    const sinceBoot=Date.now()
    const localTime=()=>clock.local_ms+Date.now()-sinceBoot
    const close=(23*60+46)*60_000
    const hardStop=(23*60+59)*60_000
    if((preview && localTime()>=close) ||
      (!preview&&(localTime()<close-8*60_000||localTime()>=hardStop))) {
      throw Error('outside_cloud_runner_window')
    }
    await target.connect()
    connectedTarget=true
    const {rows:[lock]}=await target.query('select pg_try_advisory_lock(hashtext($1),hashtext($2)) claimed',
      ['helpeat-outing-cloud-'+(preview?'preview':'nightly'),clock.service_day])
    if(!lock.claimed) {
      event('helpeat_outing_cloud_already_running',{service_day:clock.service_day})
      return
    }
    const {rows:[existing]}=await target.query(`select id,ready_at from private.helpeat_outing_national_release
      where service_day=$1 and preview=$2 and sealed_at is not null and failure is null
      order by cutoff desc limit 1`,[clock.service_day,preview])
    release=existing?.id
    if(!release) {
      if(!preview) {
        const delay=close-localTime()
        if(delay>0) await setTimeout(delay)
        if(localTime()>=close+60_000) throw Error('canonical_capture_window_missed')
      }
      const captured=await command(preview?'preview':'capture')
      release=captured.release
      event('helpeat_outing_cloud_captured',{service_day:clock.service_day,release,examined:captured.examined,loaded:captured.loaded})
    }
    const deadline=preview?close-120_000:hardStop
    const budget=()=>Math.floor(Math.min(deadline-localTime(),preview?19*60_000:10*60_000))
    if(!existing?.ready_at&&budget()>=1000) await command('prepare-edge',release,budget())
    const status=async()=>(await target.query(`select r.ready_at,count(w.venue) filter(where w.version is null and not w.remove)::int pending,
      extract(epoch from (min(w.lease_until) filter(where w.version is null and not w.remove
        and w.attempts<3 and w.lease_until>statement_timestamp())-statement_timestamp()))::float8*1000 next_lease_ms
      from private.helpeat_outing_national_release r left join private.helpeat_outing_national_work w on w.release=r.id
      where r.id=$1 group by r.id`,[release])).rows[0]
    let state=await status()
    if(!state?.ready_at&&state?.next_lease_ms>0&&state.next_lease_ms+1000<budget()) {
      event('helpeat_outing_cloud_waiting_for_lease',{release,wait_ms:Math.ceil(state.next_lease_ms)})
      await setTimeout(Math.ceil(state.next_lease_ms)+100)
      if(budget()>=1000) await command('prepare-edge',release,budget())
      state=await status()
    }
    if(!state?.ready_at) throw Error('catalogue_preparation_incomplete')
    const storageBudget=budget()
    if(withStorage&&storageBudget<1000) throw Error('storage_preparation_window_elapsed')
    const storage=withStorage?await command('prepare-storage',release,storageBudget):undefined
    if(withStorage&&!storage?.ready) throw Error('storage_preparation_incomplete')
    event('helpeat_outing_cloud_ready',
      {service_day:clock.service_day,release,pending:state.pending,storage,until_close_ms:deadline-localTime()})
  } finally {
    if(connectedSource) await source.end()
    if(connectedTarget) await target.end()
  }
}

try {await run()}
catch(error) {
  event('helpeat_outing_cloud_failed',{reason:error instanceof Error&&/^[a-z0-9_]+$/.test(error.message)?error.message:'runtime_error'})
  process.exitCode=1
}
