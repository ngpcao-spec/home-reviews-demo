import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

const [psql,port,user,inputPath,definitionsPath,outputPath,scale='1',variant='fast'] = process.argv.slice(2)
if (!outputPath || !/^\d{4,5}$/u.test(port) || !/^[a-z_][a-z_0-9]*$/u.test(user)
    || !['1','2'].includes(scale) || !['fast','daily'].includes(variant)) {
  throw Error('Usage: node scripts/benchmark-helpeat-outing-fast-read.mjs <psql> <loopback port> <local user> <frozen native input> <legacy SQL definitions> <result JSON> [1|2] [fast|daily]')
}
const daily=variant==='daily'
const local = name => readFileSync(new URL('../'+name,import.meta.url),'utf8')
const data = JSON.parse(readFileSync(inputPath,'utf8'))
const originalCount = data.raw.restaurants.length
if (scale==='2') {
  // Preserve the archived scenario inputs. The second set is volume only,
  // with synthetic identifiers and the same source and report sizes.
  const key = (group,i) => 'f'+group+'000000-0000-4000-8000-'+String(i+1).padStart(12,'0')
  const ids = new Map(data.raw.restaurants.map(({id},i)=>[id,key(1,i)]))
  const echo = venue => ({...venue,id:ids.get(venue.id),placeId:venue.placeId ? venue.placeId+'-benchmark' : venue.placeId})
  data.raw.restaurants.push(...data.raw.restaurants.map(echo))
  data.compiled.restaurants.push(...data.compiled.restaurants.map(echo))
  data.evidence.push(...data.evidence.map((p,i)=>({...p,establishmentId:ids.get(p.establishmentId),publicationId:key(2,i)})))
  for (const index of Object.values(data.indices)) {
    index.catalogue.restaurants.push(...index.catalogue.restaurants.map(echo))
    for (const [id,ranking] of Object.entries(index.ranking)) index.ranking[ids.get(id)] = ranking
  }
}
const fixture = 'helpeat_outing_fast_bench_'+process.pid
const literal = value => "'"+String(value).replaceAll("'","''")+"'"
const json = value => literal(JSON.stringify(value))+'::jsonb'
const sql = (query,db=fixture) => execFileSync(psql,['-X','-qAt','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p',port,'-U',user,'-d',db],{
  input:'set standard_conforming_strings=on;\n'+query,encoding:'utf8',maxBuffer:40_000_000,windowsHide:true,
  env:{...process.env,PGCLIENTENCODING:'UTF8'},
}).trim()
const single = query => JSON.parse(sql(query))
const median = (values) => [...values].sort((a,b)=>a-b)[Math.floor(values.length/2)]
const repetitions = daily ? 3 : 5
function asyncSql(statement) {
  return new Promise((resolve,reject)=>{
    const child = execFile(psql,['-X','-qAt','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p',port,'-U',user,'-d',fixture],
      {windowsHide:true,encoding:'utf8',maxBuffer:40_000_000,env:{...process.env,PGCLIENTENCODING:'UTF8'}},
      (error,stdout)=>error?reject(error):resolve(stdout.trim()))
    child.stdin.end(statement)
  })
}

sql('create database '+fixture+';','postgres')
try {
  sql(local('tests/fixtures/helpeat-outing-fast-sources.sql').replace(/^create role anon; create role authenticated; create role service_role;\r?\n/mu,''))
  sql(readFileSync(definitionsPath,'utf8'))
  sql(daily ? `alter table private.restaurant_dishes alter column dish_id type uuid using null::uuid;
    alter table private.restaurant_dishes add column enabled boolean not null default true;
    ${local('supabase/migrations/20261221100408_helpeat_outing_daily_publication.sql')}`
    : local('tests/fixtures/helpeat-outing-fast-b59.sql'))

  const scope = venue => 'establishment:'+venue
  const raw = new Map(data.raw.restaurants.map(r=>[r.id,r]))
  const culinary = Object.fromEntries(data.compiled.restaurants.map(r=>[r.id,r.culinaryD]))
  const active = data.raw.restaurants.map(({id,placeId})=>({id,place_id:placeId??null}))
  const menus = data.evidence.filter(p=>raw.has(p.establishmentId)).map((p,i)=>({
    venue:p.establishmentId,scope:scope(p.establishmentId),menu:p.publicationId,place:raw.get(p.establishmentId).placeId??null,
    source:'fixture-source-'+i,originals:p.offers.flatMap(o=>o.originals),
  }))
  const sites = [...raw.values()].map(row=>{
    const {reportSheets,homeScore,homeScoreMax,homeReviewCount, ...core} = row
    return {id:core.id,place_id:core.placeId??null,core:JSON.stringify(core),
      rating:{homeScore,homeScoreMax,homeReviewCount},reports:JSON.stringify(reportSheets??[])}
  })
  const batches = (items,size,insert) => { for (let offset=0;offset<items.length;offset+=size) sql(insert(json(items.slice(offset,offset+size)))) }
  batches(active,40,rows=>`insert into public.establishments select id,'30000000-0000-4000-8000-000000000001',place_id,true
    from jsonb_to_recordset(${rows}) a(id uuid,place_id text);`)
  batches(sites,10,rows=>`insert into private.helpeat_common_catalog
    select id,place_id,core,rating,reports,null from jsonb_to_recordset(${rows}) a(id uuid,place_id text,core text,rating jsonb,reports text);`)
  batches(menus,10,rows=>`
    insert into private.menu_dish_ai_runs select menu,place,'succeeded','menu-dish-ai-v14'
      from jsonb_to_recordset(${rows}) a(menu uuid,place text) on conflict do nothing;
    insert into private.menu_dish_ai_targets select venue,scope,menu,source,menu,source,originals
      from jsonb_to_recordset(${rows}) a(venue uuid,scope text,menu uuid,source text,originals jsonb);
    insert into private.restaurant_dish_profiles select scope,1 from jsonb_to_recordset(${rows}) a(scope text) on conflict do nothing;
    insert into private.dish_menu_evidence
      select scope,source,ordinal::int,ordinal,'associated',evidence
      from jsonb_to_recordset(${rows}) a(scope text,source text,originals jsonb),
        lateral jsonb_array_elements(a.originals) with ordinality as e(evidence,ordinal);`)
  if (daily) {
    const associations=data.evidence.flatMap(publication=>publication.offers.filter(offer=>
      /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(offer.dishId))
      .map(offer=>({scope:scope(publication.establishmentId),dish:offer.dishId})))
    batches(associations,300,rows=>`insert into private.restaurant_dishes(scope,dish_id,origin)
      select scope,dish,'automatic' from jsonb_to_recordset(${rows}) a(scope text,dish uuid) on conflict do nothing;`)
  }
  sql(`update private.helpeat_common_publication set terms=${literal(JSON.stringify(data.raw.dishTerms))};
    insert into private.helpeat_menu_cleanup_batches values('40000000-0000-4000-8000-000000000001',true);
    insert into private.helpeat_menu_cleanup_lots
      select '40000000-0000-4000-8000-000000000001',t.establishment_id,e.place_id,t.scope,t.source_run,
        encode(sha256(convert_to(t.source_raw::text,'UTF8')),'hex'),t.published_id,1,
        encode(sha256(convert_to('[]','UTF8')),'hex'),'{}','{"vi":["Menu"]}'
      from private.menu_dish_ai_targets t join public.establishments e on e.id=t.establishment_id
      order by pg_column_size(t.source_raw) desc limit 2;
    analyze;`)

  for (const locale of ['vi','fr']) {
    const lang = literal(locale)
    const old = single(`select json_build_object('basis',basis,'observed_at',observed_at)
      from public.helpeat_outing_d_catalog(${lang},'menu-v14-d-3');`)
    assert.equal(single(`select to_jsonb(public.helpeat_outing_d_publish(${lang},${literal(old.basis)},${literal(old.observed_at)},${json(culinary)}));`),true)
    if (!daily) {
      const lease = sql(`select public.helpeat_outing_fast_claim(${lang});`)
      assert.equal(single(`select to_jsonb(public.helpeat_outing_fast_publish(${lang},${literal(lease)},627,'projected',
        ${json(data.indices[locale])},${json(data.compiled.restaurants.map(({culinaryD,...venue})=>venue))}));`),true)
    }
  }

  const day = "((statement_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date)"
  const midnight = offset=>`private.helpeat_outing_daily_midnight(${day}+${offset})`
  const size = (response,expr)=>single(`with response as materialized (select ${response} j)
    select json_build_object('ms',j->'sql_ms','bytes',octet_length(j::text),${expr}) from response;`)
  const fromIndex = (locale,pin='null',started='null')=>`public.helpeat_outing_daily_index(${literal(locale)},${pin},${started})`
  const fromDetails = (locale,pin,ids)=>`public.helpeat_outing_daily_details(${literal(locale)},${literal(pin)},
    array[${ids.map(literal).join(',')}]::uuid[],'{}'::uuid[])`
  const activate = (offset,delay=0)=>sql(`select private.helpeat_outing_daily_activate_at(${midnight(offset)}+${delay}*interval '1 second');`)
  const built = []
  let concurrent = null
  if (daily) {
    const {compileDailyOutings} = await import('../supabase/functions/_shared/restaurant-light-v12-daily-build.ts')
    for (const offset of [-1,0]) {
      const {id,lease} = single(`with building as (
        insert into private.helpeat_outing_daily_builds(service_day,lease_until)
        values (${day}+${offset},statement_timestamp()+interval '10 minutes') returning id,lease)
        select row_to_json(building) from building;`)
      const before=sql('select pg_current_wal_insert_lsn();')
      const captureStarted=performance.now()
      const capture = single(`begin isolation level repeatable read read only;
        select private.helpeat_outing_daily_capture_at(${literal(id)},${literal(lease)},'menu-v14-d-3',
          ${midnight(offset)}-interval '13 minutes 37 seconds'); commit;`)
      const captureMs=performance.now()-captureStarted
      assert.equal(capture.catalogue.restaurants.length,active.length)
      assert.equal(Object.keys(capture.bindings).length,active.length)
      const storeStarted=performance.now()
      assert.equal(single(`select to_jsonb(public.helpeat_outing_daily_store(${literal(id)},${literal(lease)},${json(capture)}));`),true)
      const storeMs=performance.now()-storeStarted
      const compileStarted=performance.now()
      const cpuStarted=process.cpuUsage()
      const fragments=single(`select jsonb_agg(jsonb_build_object('part',part,'input',input) order by part)
         from private.helpeat_outing_daily_parts where publication=${literal(id)};`)
      assert.equal(fragments.length,Math.ceil(active.length/8))
      const partTimings=[]
      const parts=fragments.map(({part,input})=>{
        const started=performance.now(),cpu=process.cpuUsage()
        const publication=compileDailyOutings(input)
        const used=process.cpuUsage(cpu)
        partTimings.push({part,venues:publication.details.length,wall_ms:performance.now()-started,
          cpu_ms:(used.user+used.system)/1000})
        return {part,vi:publication.vi,fr:publication.fr,labels:publication.labels}
      })
      const compileCpu=process.cpuUsage(cpuStarted)
      const compileMs=performance.now()-compileStarted
      const stageStarted=performance.now()
      // Persist the same per-part outputs as the worker. The lease-protected
      // wire contract is exercised separately by the SQL and Edge tests.
      sql(`update private.helpeat_outing_daily_parts p set vi=a.vi,fr=a.fr,labels=a.labels
        from jsonb_to_recordset(${json(parts)}) a(part int,vi jsonb,fr jsonb,labels jsonb)
        where p.publication=${literal(id)} and p.part=a.part;`)
      assert.equal(sql(`select private.helpeat_outing_daily_assemble_at(${midnight(offset)}-interval '2 minutes');`),id)
      const stageMs=performance.now()-stageStarted
      const wal=Number(sql(`select pg_wal_lsn_diff(pg_current_wal_insert_lsn(),${literal(before)}::pg_lsn);`))
      built.push({publication:id,cutoff:capture.capturedAt,venues:capture.catalogue.restaurants.length,
        capture_bytes:Buffer.byteLength(JSON.stringify(capture)),capture_ms:captureMs,store_ms:storeMs,
        compile_ms:compileMs,compile_cpu_ms:(compileCpu.user+compileCpu.system)/1000,stage_ms:stageMs,wal_bytes:wal,
        max_part_cpu_ms:Math.max(...partTimings.map(x=>x.cpu_ms)),parts:partTimings})
      // The virtual date simulates the wall-clock boundary. The captured data
      // and stage transaction were actually read and written to the fixture.
      sql(`update private.helpeat_outing_daily_builds set ready_at=captured_at where id=${literal(id)};`)
      if (offset===-1) assert.equal(activate(-1),id)
    }
    const [previous,next]=built.map(x=>x.publication)
    assert.equal(activate(0,60),'')
    assert.equal(size(fromIndex('vi'),"'publication',j->'publication'").publication,previous)
    assert.equal(activate(0),next)
    assert.equal(size(fromIndex('fr'),"'publication',j->'publication'").publication,next)
    assert.equal(size(fromIndex('vi','null',`${midnight(0)}-interval '1 second'`),"'publication',j->'publication'").publication,previous)
    assert.equal(size(fromDetails('vi',previous,active.slice(0,1).map(x=>x.id)),"'count',jsonb_array_length(j->'items')").count,1)

    const updates=active.slice(0,3).map(({id},i)=>asyncSql(`
      begin; set application_name='outing-bench-import'; update private.helpeat_common_catalog
      set reports_fr='[]' where establishment_id=${literal(id)};
      insert into private.helpeat_common_changes values(${literal(id)},${i+1},7,null);
      select pg_sleep(3); commit;
    `))
    try {
      let imports=0
      for (let tryNo=0;tryNo<10 && imports<updates.length;tryNo++) {
        imports=Number(await asyncSql("select count(*) from pg_stat_activity where application_name='outing-bench-import' and wait_event='PgSleep';"))
      }
      assert.equal(imports,updates.length)
      const parallel = await Promise.all(Array.from({length:12},async (_,i)=>{
        const locale=i%2?'fr':'vi'
        const started=performance.now()
        const reply=JSON.parse(await asyncSql(`with response as materialized (select ${fromIndex(locale)} j)
          select json_build_object('publication',j->'publication','ms',j->'sql_ms') from response;`))
        const tail=JSON.parse(await asyncSql(`with response as materialized
          (select ${fromDetails(locale,reply.publication,active.slice(0,2).map(x=>x.id))} j)
          select json_build_object('count',jsonb_array_length(j->'items'),'ms',j->'sql_ms') from response;`))
        assert.equal(reply.publication,next)
        assert.equal(tail.count,2)
        return {sql_ms:reply.ms+tail.ms,wall_ms:performance.now()-started}
      }))
      concurrent={imports,readers:parallel.length,sql_median_ms:median(parallel.map(x=>x.sql_ms)),
        sql_max_ms:Math.max(...parallel.map(x=>x.sql_ms)),psql_roundtrip_max_ms:Math.max(...parallel.map(x=>x.wall_ms))}
    } finally {
      await Promise.all(updates)
    }
    assert.equal(size(fromIndex('vi'),"'publication',j->'publication'").publication,next)
    sql('truncate private.helpeat_common_changes;')
  }

  const measures = data.cases.map(({wish,locale,ids})=>{
    const lang = literal(locale)
    const samples = []
    for (let run=0;run<repetitions;run++) {
      const old = single(`select json_build_object('ms',sql_ms,'bytes',octet_length(row_to_json(reply)::text),'hit',culinary is not null)
        from public.helpeat_outing_d_catalog(${lang},'menu-v14-d-3') reply;`)
      assert.equal(old.hit,true)
      const head = size(daily?fromIndex(locale):`public.helpeat_outing_fast_index(${lang})`,"'publication',j->'publication'")
      assert.match(head.publication,/^[0-9a-f-]{36}$/u)
      const tail = ids.length ? size(daily?fromDetails(locale,head.publication,ids)
        : `public.helpeat_outing_fast_details(${lang},${literal(head.publication)},array[${ids.map(literal).join(',')}]::uuid[])`,
      "'count',jsonb_array_length(j->'items')")
        : {ms:0,bytes:0,count:0}
      assert.equal(tail.count,ids.length)
      const guardMs = daily ? single(`with timed as materialized (select clock_timestamp() as started),
        checked as materialized (select public.helpeat_outing_daily_check(${literal(head.publication)},'{}'::uuid[]) ok from timed)
        select json_build_object('ok',ok,'ms',1000*extract(epoch from clock_timestamp()-started)) from checked,timed;`) : {ok:true,ms:0}
      assert.equal(guardMs.ok,true)
      samples.push({old_sql_ms:old.ms,index_sql_ms:head.ms,details_sql_ms:tail.ms,new_sql_ms:head.ms+tail.ms,
        ...(daily ? {guard_sql_ms:guardMs.ms,guarded_sql_ms:head.ms+tail.ms+guardMs.ms} : {}),
        old_bytes:old.bytes,new_bytes:head.bytes+tail.bytes+(daily?4:0)})
    }
    const summary = Object.fromEntries(Object.keys(samples[0]).map(key=>[key,median(samples.map(x=>x[key]))]))
    return {wish,locale,candidates:ids.length,...summary,all_sql_samples:samples}
  })
  const storage = single(`select json_build_object('publication_bytes',pg_total_relation_size('private.helpeat_outing_${daily?'daily_locales':'fast_publications'}'),
    'venue_bytes',pg_total_relation_size('private.helpeat_outing_${daily?'daily_venues':'fast_venues'}')
    ${daily?",'build_bytes',pg_total_relation_size('private.helpeat_outing_daily_builds'),'parts_bytes',pg_total_relation_size('private.helpeat_outing_daily_parts')":''});`)
  const probe=(expression)=> {
    const [{Plan}]=single(`set track_io_timing=on; explain (analyze,buffers,wal,format json) select ${expression};`)
    return Object.fromEntries(Object.entries(Plan).filter(([key])=>/Blocks|WAL|I\/O/u.test(key)))
  }
  let localHttp=null
  if (daily) {
    const modulePath=process.env.HELPEAT_OUTING_BENCH_PG_MODULE
    const pg=modulePath ? (await import(pathToFileURL(modulePath).href)).default : null
    const pool=pg ? new pg.Pool({host:'127.0.0.1',port:Number(port),user,database:fixture,max:4}) : null
    const rawSql=async statement=>{
      if (!pool) return asyncSql(statement)
      const result=await pool.query(statement)
      return result.rows[0].payload
    }
    const server=createServer(async (request,response)=>{
      try {
        const params=new URL(request.url,'http://127.0.0.1').searchParams
        const locale=params.get('locale')==='fr'?'fr':'vi'
        const pin=params.get('pin')
        const ids=params.getAll('id')
        const path=request.url.split('?')[0]
        const expression=path==='/legacy'
          ? `select row_to_json(r)::text payload from public.helpeat_outing_d_catalog(${literal(locale)},'menu-v14-d-3') r;`
          : path==='/index' ? `select ${fromIndex(locale)}::text payload;`
          : path==='/details' ? `select ${fromDetails(locale,pin,ids)}::text payload;`
          : `select to_jsonb(public.helpeat_outing_daily_check(${literal(pin)},'{}'::uuid[]))::text payload;`
        const payload=await rawSql(expression)
        response.writeHead(200,{'Content-Type':'application/json'}).end(payload)
      } catch {
        response.writeHead(503).end()
      }
    })
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    try {
      const base='http://127.0.0.1:'+server.address().port
      const request=async (path,params)=>{
        const started=performance.now()
        const reply=await fetch(base+path+'?'+params)
        assert.equal(reply.ok,true)
        const headers=performance.now()
        const bytes=await reply.arrayBuffer()
        return {data:JSON.parse(new TextDecoder().decode(bytes)),ms:performance.now()-started,transfer_ms:performance.now()-headers,bytes:bytes.byteLength}
      }
      const cases=[]
      for (const sample of data.cases.filter(item=>['Hai san tuoi','Tom nuong','Nha hang am cung',''].includes(item.wish))) {
        const params=new URLSearchParams({locale:sample.locale})
        const legacy=await request('/legacy',params)
        const head=await request('/index',params)
        params.set('pin',head.data.publication)
        for (const id of sample.ids) params.append('id',id)
        const detail=sample.ids.length ? await request('/details',params) : {ms:0,transfer_ms:0,bytes:0,data:{items:[]}}
        const guard=await request('/check',params)
        assert.equal(detail.data.items.length,sample.ids.length)
        assert.equal(guard.data,true)
        cases.push({wish:sample.wish,legacy_ms:legacy.ms,prepared_ms:head.ms+detail.ms+guard.ms,
          prepared_index_ms:head.ms,prepared_details_ms:detail.ms,prepared_check_ms:guard.ms,
          legacy_bytes:legacy.bytes,prepared_bytes:head.bytes+detail.bytes+guard.bytes,
          prepared_body_ms:head.transfer_ms+detail.transfer_ms+guard.transfer_ms})
      }
      localHttp={driver:pool?'pg pool on loopback':'one psql process per RPC',cases}
    } finally {
      await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()))
      await pool?.end()
    }
  }
  const result = {postgres:sql('show server_version;'),archived_restaurants:originalCount,measurement_restaurants:active.length,menu_publications:menus.length,
    proof_rows:menus.reduce((n,x)=>n+x.originals.length,0),provider_calls:0,variant,storage,measures,
    ...(daily?{built,concurrent,local_http:localHttp,buffers:{old:probe("public.helpeat_outing_d_catalog('vi','menu-v14-d-3')"),
      index:probe(fromIndex('vi')),details:probe(fromDetails('vi',built.at(-1).publication,active.slice(0,2).map(x=>x.id)))}}:{})}
  writeFileSync(outputPath,JSON.stringify(result,null,2)+'\n')
  process.stdout.write(JSON.stringify({...result,measures:measures.map(({all_sql_samples,...x})=>x)},null,2)+'\n')
} finally {
  sql('drop database '+fixture+';','postgres')
}
