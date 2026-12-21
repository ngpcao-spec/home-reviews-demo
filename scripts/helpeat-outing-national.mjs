import {pathToFileURL} from 'node:url'
import {captureNationalSource} from './helpeat-outing-national-source.mjs'
import {prepareNationalOutingBatch} from '../supabase/functions/_shared/restaurant-light-v12-national.ts'
import {prepareStoredPublication,storageWriter} from './helpeat-outing-storage.mjs'

export async function nationalPgDriver() {
  const path=process.env.HELPEAT_OUTING_BENCH_PG_MODULE
  if(!path) throw Error('Set HELPEAT_OUTING_BENCH_PG_MODULE to the pinned pg driver module')
  return (await import(pathToFileURL(path).href)).default
}

export function pgPreparationRpc(client) {
  return async (operation,args)=>{
    const result=operation==='claim'
      ? await client.query('select public.helpeat_outing_national_claim($1,$2,$3) value',[args.p_release,args.p_limit,args.p_bytes])
      : operation==='proofs'
        ? await client.query('select public.helpeat_outing_national_proofs($1) value',[args.p_keys])
        : await client.query('select public.helpeat_outing_national_finish($1,$2) value',[args.p_release,JSON.stringify(args.p_results)])
    return result.rows[0].value
  }
}

async function main() {
  let [operation,arg=process.env.HELPEAT_OUTING_RELEASE]=process.argv.slice(2)
  const stageStorage=operation==='nightly-storage'||operation==='prepare-edge-storage'||operation==='prepare-storage'
  const {Client}=await nationalPgDriver()
  const target=process.env.HELPEAT_OUTING_CATALOGUE_DB
  if(!target) throw Error('Set the isolated catalogue database connection')
  const writer=new Client({connectionString:target})
  await writer.connect()
  try {
    if(operation==='capture'||operation==='preview'||operation==='nightly'||operation==='nightly-storage') {
      const source=process.env.HELPEAT_OUTING_SOURCE_DB
      if(!source) throw Error('Set the source snapshot connection')
      const reader=new Client({connectionString:source})
      await reader.connect()
      let captured
      try { captured=await captureNationalSource(reader,writer,{
        preview:operation==='preview',epoch:process.env.HELPEAT_OUTING_SOURCE_EPOCH,
        maxWriterPageBytes:Number(process.env.HELPEAT_OUTING_CAPTURE_PAGE_BYTES??1_500_000),
        captureBudgetMs:Number(process.env.HELPEAT_OUTING_CAPTURE_BUDGET_MS??(operation==='preview'?600_000:120_000)),
      }) } finally { await reader.end() }
      console.log(JSON.stringify(captured))
      if(operation!=='nightly'&&operation!=='nightly-storage') return
      arg=captured.release
      operation='prepare-edge'
    }
    if(operation==='prepare-edge-storage') operation='prepare-edge'
    if(operation==='prepare'||operation==='prepare-edge') {
      if(!/^[0-9a-f-]{36}$/i.test(arg??'')) throw Error('Provide the captured release UUID')
      const width=Number(process.env.HELPEAT_OUTING_BATCH_SIZE??8)
      const bytes=Number(process.env.HELPEAT_OUTING_BATCH_BYTES??1_400_000)
      const maxMs=Number(process.env.HELPEAT_OUTING_PREPARE_BUDGET_MS??600_000)
      if(!Number.isSafeInteger(width)||width<1||width>12||!Number.isSafeInteger(bytes)||bytes<50_000||bytes>2_500_000
        ||!Number.isSafeInteger(maxMs)||maxMs<1000) throw Error('Invalid worker budget')
      const url=process.env.HELPEAT_OUTING_WORKER_URL
      const token=process.env.HELPEAT_OUTING_DAILY_WORKER_TOKEN
      if(operation==='prepare-edge'&&(!url||!token)) throw Error('Set the isolated worker URL and token')
      const alreadyReady=stageStorage&&(await writer.query(`select ready_at is not null as ready
        from private.helpeat_outing_national_release where id=$1 and failure is null and published_at is null`,[arg])).rows[0]?.ready
      const started=performance.now(),results=[]
      let limit=width
      // Serial by default. Operators can add a small, monitored number of
      // workers against the same release without dispatching duplicates.
      while(!alreadyReady&&performance.now()-started<maxMs) {
        const result=operation==='prepare' ? await prepareNationalOutingBatch(pgPreparationRpc(writer),arg,{limit,bytes})
          : await fetch(url,{method:'POST',redirect:'error',headers:{authorization:'Bearer '+token,'content-type':'application/json'},
            body:JSON.stringify({release:arg,limit,bytes}),signal:AbortSignal.timeout(45_000)})
            .then(async reply=>{if(!reply.ok) throw Error('Worker HTTP '+reply.status);return reply.json()})
        if(!result.claimed) break
        results.push(result)
        if(result.compile_ms>750 || Number(result.heap_bytes)>160*1024*1024) limit=Math.max(1,Math.floor(limit/2))
        else if(result.compile_ms<250 && result.claimed===limit) limit=Math.min(width,limit+1)
      }
      const {rows:[state]}=await writer.query('select private.helpeat_outing_national_ready($1) ready',[arg])
      const ready=Boolean(alreadyReady||state.ready)
      console.log(JSON.stringify({release:arg,ready,batches:results}))
      if(stageStorage&&!ready) throw Error('Catalogue preparation incomplete; resume this release before Storage staging')
    } else if(operation==='prune') {
      await writer.query('select private.helpeat_outing_national_prune()')
    } else if(operation!=='prepare-storage') {
      throw Error('Use nightly, nightly-storage, capture, preview, prepare, prepare-edge, prepare-edge-storage, prepare-storage or prune')
    }
    if(stageStorage){
      const bucket=process.env.HELPEAT_OUTING_STORAGE_BUCKET??''
      const url=process.env.HELPEAT_OUTING_STORAGE_API??''
      const key=process.env.HELPEAT_OUTING_STORAGE_WRITER_KEY??''
      const result=await prepareStoredPublication(writer,arg,{bucket,write:storageWriter(url,key,bucket),
        maxMs:Number(process.env.HELPEAT_OUTING_STORAGE_BUDGET_MS??360_000)})
      console.log(JSON.stringify(result))
      if(!result.ready) throw Error('Catalogue Storage preparation deferred; resume this release')
    }
  } finally { await writer.end() }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await main()
