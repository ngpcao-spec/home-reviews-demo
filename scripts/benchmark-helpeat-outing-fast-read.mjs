import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

const [psql,port,user,inputPath,definitionsPath,outputPath,scale='1'] = process.argv.slice(2)
if (!outputPath || !/^\d{4,5}$/u.test(port) || !/^[a-z_][a-z_0-9]*$/u.test(user) || !['1','2'].includes(scale)) {
  throw Error('Usage: node scripts/benchmark-helpeat-outing-fast-read.mjs <psql> <loopback port> <local user> <frozen native input> <legacy SQL definitions> <result JSON> [1|2]')
}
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
  input:'set standard_conforming_strings=on;\n'+query,encoding:'utf8',maxBuffer:2_000_000,windowsHide:true,
  env:{...process.env,PGCLIENTENCODING:'UTF8'},
}).trim()
const single = query => JSON.parse(sql(query))
const median = (values) => [...values].sort((a,b)=>a-b)[Math.floor(values.length/2)]

sql('create database '+fixture+';','postgres')
try {
  sql(local('tests/fixtures/helpeat-outing-fast-sources.sql').replace(/^create role anon; create role authenticated; create role service_role;\r?\n/mu,''))
  sql(readFileSync(definitionsPath,'utf8'))
  sql(local('supabase/migrations/20261221090000_helpeat_outing_fast_read.sql'))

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
    const lease = sql(`select public.helpeat_outing_fast_claim(${lang});`)
    assert.equal(single(`select to_jsonb(public.helpeat_outing_fast_publish(${lang},${literal(lease)},627,'projected',
      ${json(data.indices[locale])},${json(data.compiled.restaurants.map(({culinaryD,...venue})=>venue))}));`),true)
  }

  const measures = data.cases.map(({wish,locale,ids})=>{
    const lang = literal(locale)
    const samples = []
    for (let run=0;run<5;run++) {
      const old = single(`select json_build_object('ms',sql_ms,'bytes',octet_length(row_to_json(reply)::text),'hit',culinary is not null)
        from public.helpeat_outing_d_catalog(${lang},'menu-v14-d-3') reply;`)
      assert.equal(old.hit,true)
      const head = single(`with response as materialized (select public.helpeat_outing_fast_index(${lang}) j)
        select json_build_object('ms',j->'sql_ms','bytes',octet_length(j::text),'publication',j->'publication') from response;`)
      assert.match(head.publication,/^[0-9a-f-]{36}$/u)
      const tail = ids.length ? single(`with response as materialized (
          select public.helpeat_outing_fast_details(${lang},${literal(head.publication)},
            array[${ids.map(literal).join(',')}]::uuid[]) j)
        select json_build_object('ms',j->'sql_ms','bytes',octet_length(j::text),'count',jsonb_array_length(j->'items')) from response;`)
        : {ms:0,bytes:0,count:0}
      assert.equal(tail.count,ids.length)
      samples.push({old_sql_ms:old.ms,index_sql_ms:head.ms,details_sql_ms:tail.ms,new_sql_ms:head.ms+tail.ms,
        old_bytes:old.bytes,new_bytes:head.bytes+tail.bytes})
    }
    const summary = Object.fromEntries(Object.keys(samples[0]).map(key=>[key,median(samples.map(x=>x[key]))]))
    return {wish,locale,candidates:ids.length,...summary,all_sql_samples:samples}
  })
  const storage = single(`select json_build_object('publication_bytes',pg_total_relation_size('private.helpeat_outing_fast_publications'),
    'venue_bytes',pg_total_relation_size('private.helpeat_outing_fast_venues'));`)
  const result = {postgres:sql('show server_version;'),archived_restaurants:originalCount,measurement_restaurants:active.length,menu_publications:menus.length,
    proof_rows:menus.reduce((n,x)=>n+x.originals.length,0),provider_calls:0,storage,measures}
  writeFileSync(outputPath,JSON.stringify(result,null,2)+'\n')
  process.stdout.write(JSON.stringify({...result,measures:measures.map(({all_sql_samples,...x})=>x)},null,2)+'\n')
} finally {
  sql('drop database '+fixture+';','postgres')
}
