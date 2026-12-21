// Run the capture against a session/direct PostgreSQL connection. Every
// source row and V14 reconciliation is read on the same MVCC snapshot.
// The writer uses a different connection and writes only outing tables.
import {Buffer} from 'node:buffer'
import {nationalDictionary} from '../supabase/functions/_shared/restaurant-light-v12-national.ts'

export const sourceStatus = `
  select statement_timestamp() as cutoff,pg_current_snapshot()::text snapshot,
    floor(pg_snapshot_xmax(pg_current_snapshot())::text::numeric / 4294967296)::bigint as xid_epoch,
    ((statement_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date+1)::text as service_day,
    (select outing_revision from private.helpeat_common_publication) as revision,
    (select terms::jsonb from private.helpeat_common_publication) as terms,
    (select count(*)::int from private.helpeat_common_catalog c join public.establishments e on e.id=c.establishment_id and e.active) as count,
    coalesce((select outing_active from private.helpeat_common_rollout),false)
      and exists(select from private.helpeat_common_publication where enabled and terms is not null
        and reconciled_at is not null and reports_reconciled_at is not null)
      and not exists(select from private.helpeat_common_changes where mask & 7 > 0 or report_error is not null) as ready,
    set_config('request.path','/rpc/helpeat_outing_d_catalog',true)`

export const sourceCleanup = `
  select distinct r.establishment_id as venue
  from private.helpeat_menu_cleanup_batches b cross join lateral private.helpeat_menu_cleanup_ready(b.id) r
  where b.active and r.outing_menu <> '{}'::jsonb`

// These tokens identify source rows visible in this specific snapshot.
// The durable material version is SHA-256 of the actual JSON components.
// A row-token change alone schedules no preparation.
export const sourceHeads = `
  with venues as materialized (
    select e.id,e.organization_id,e.place_id,private.dish_scope(e.id) as scope,c.xmin::text core_xid
    from private.helpeat_common_catalog c join public.establishments e on e.id=c.establishment_id and e.active
  ), bindings as materialized (
    select v.*,t.published_id as menu_publication,t.published_source_run as menu_run,t.xmin::text as menu_xid
    from venues v left join private.menu_dish_ai_targets t on t.establishment_id=v.id and t.scope=v.scope
      and t.published_source_run is not null and not v.id=any($1::uuid[])
      and exists(select from private.menu_dish_ai_runs r where r.id=t.published_id and r.place_id=v.place_id
        and r.status='succeeded' and r.contract='menu-dish-ai-v14')
  ), dish_names as (
    select encode(sha256(convert_to(coalesce(string_agg(id::text||':'||xmin::text,',' order by id),''),'UTF8')),'hex') generation
    from private.dish_names
  )
  select p.id,encode(sha256(convert_to(jsonb_build_array(
    $2::text,p.id,p.organization_id,p.place_id,p.scope,p.core_xid,p.menu_publication,p.menu_run,p.menu_xid,
    (select r.xmin::text from private.menu_dish_ai_runs r where r.id=p.menu_publication),
    p.id=any($1::uuid[]),case when p.menu_publication is not null then n.generation end,
    (select a.revision from private.restaurant_dish_profiles a where a.scope=p.scope),
    (select string_agg(a.xmin::text,',' order by a.dish_id) from private.restaurant_dishes a where a.scope=p.scope),
    (select string_agg(e.xmin::text,',' order by e.source_row)
      from private.dish_menu_evidence e where e.scope=p.scope and e.run_id=p.menu_run),
    (select string_agg(v.xmin::text,',' order by v.source_row,v.classification_id,v.dish_id)
      from private.menu_v14_variant_reviews v where v.scope=p.scope and v.source_run=p.menu_run),
    (select to_jsonb(s)-'updated_at' from private.menu_dish_ai_settings s where s.singleton and p.menu_publication is not null)
  )::text,'UTF8')),'hex') witness,p.scope,p.menu_publication,p.menu_run
  from bindings p cross join dish_names n order by p.id`

export const sourceDetails = `
  with selected as materialized (
    select * from jsonb_to_recordset($1::jsonb) as s(id uuid,scope text,menu_publication uuid,menu_run text)
  ), data as (
    select e.id,jsonb_build_object(
      'organization',e.organization_id,'scope',s.scope,
      'venue',(c.outing_core::jsonb-'updated_at'-'synced_at')||c.rating||jsonb_build_object('reportSheets',c.reports_vi::jsonb),
      'reportsFr',coalesce(c.reports_fr,c.reports_vi)::jsonb,
      'dishes',coalesce((select jsonb_agg(a.dish_id order by a.dish_id)
        from private.restaurant_dishes a where a.scope=s.scope and a.enabled),'[]'::jsonb),
      'evidence',case when s.menu_publication is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object(
        'establishmentId',e.id,'publicationId',s.menu_publication,'offers',coalesce(proofs.offers,'[]'::jsonb))) end
    ) as body
    from selected s join public.establishments e on e.id=s.id and e.active
    join private.helpeat_common_catalog c on c.establishment_id=e.id
    left join lateral (
      select jsonb_agg(jsonb_build_object('dishId',o.dish_id,'display',o.offer->'display',
        'variantOf',o.offer#>>'{variantOf,name}','originals',originals.items) order by o.offer->'rows',o.dish_id) offers
      from private.menu_v14_published_offers(s.scope) o
      cross join lateral (
        select jsonb_agg(jsonb_build_object('row',ev.source_row,'name',ev.original->>'name',
          'category',ev.original->>'category') order by ev.source_row) items
        from private.dish_menu_evidence ev where ev.scope=s.scope and ev.run_id=s.menu_run
          and ev.dish_id=o.dish_id and ev.decision='associated' and (o.offer->'rows') @> jsonb_build_array(ev.source_row)
      ) originals
      where s.menu_publication is not null and originals.items is not null
    ) proofs on s.menu_publication is not null
  )
  select id,body::text as data_text,encode(sha256(convert_to(body::text,'UTF8')),'hex') material
  from data order by id`

// Bound the materialized JSON processed by each SQL statement. Keep a large
// individual venue intact and relay PostgreSQL's encoding without parsing it.
export function* splitNationalCaptureRecords(records,maxBytes) {
  let rows=[],bytes=2
  for(const record of records) {
    const size=Buffer.byteLength(record)
    if(rows.length && bytes+size+1>maxBytes) {
      yield '['+rows.join(',')+']'
      rows=[]
      bytes=2
    }
    bytes+=size+(rows.length?1:0)
    rows.push(record)
  }
  if(rows.length) yield '['+rows.join(',')+']'
}

export async function captureNationalSource(reader,writer,{preview=false,epoch,pageSize=160,maxWriterPageBytes=1_500_000,
  captureBudgetMs=120_000}={}) {
  if(!epoch || !Number.isInteger(pageSize) || pageSize<1 || pageSize>500
    || !Number.isSafeInteger(maxWriterPageBytes) || maxWriterPageBytes<50_000 || maxWriterPageBytes>4_000_000
    || !Number.isSafeInteger(captureBudgetMs) || captureBudgetMs<5000 || captureBudgetMs>900_000) {
    throw Error('Capture epoch and valid page/time budgets required')
  }
  const started=performance.now()
  let release
  try {
    await reader.query('begin isolation level repeatable read read only')
    await reader.query('set local statement_timeout = '+captureBudgetMs+
      '; set local idle_in_transaction_session_timeout = '+captureBudgetMs)
    const {rows:[source]}=await reader.query(sourceStatus)
    if(!source?.ready || !source.count || !Array.isArray(source.terms)) throw Error('Projected source not reconciled at cutoff')
    const id=epoch+':'+source.revision+':'+source.snapshot
    const {rows:[open]}=await writer.query(`select private.helpeat_outing_national_begin(
      $1,$2,$3,$4,$5,$6) id`,[source.service_day,source.cutoff,id,source.count,JSON.stringify(nationalDictionary(source.terms)),preview])
    release=open.id
    const {rows:cleanup}=await reader.query(sourceCleanup)
    await reader.query('declare outing_source no scroll cursor for '+sourceHeads,
      [cleanup.map(x=>x.venue),epoch+':'+source.xid_epoch])
    let examined=0,loaded=0,bytes=0
    for(;;) {
      if(performance.now()-started>captureBudgetMs) throw Error('Source capture exceeded its independent budget')
      const {rows:heads}=await reader.query('fetch forward '+pageSize+' from outing_source')
      if(!heads.length) break
      const {rows:known}=await writer.query(`select s.venue,s.witness,s.material from private.helpeat_outing_national_source_stamp s
        where s.venue=any($1::uuid[]) and exists(select from private.helpeat_outing_national_version v
          where v.venue=s.venue and v.material=s.material)`,[heads.map(x=>x.id)])
      const byId=new Map(known.map(row=>[row.venue,row]))
      const missing=heads.filter(h=>byId.get(h.id)?.witness!==h.witness)
      const {rows:details}=missing.length?await reader.query(sourceDetails,[JSON.stringify(missing)]):{rows:[]}
      if(details.length!==missing.length) throw Error('Incomplete source page')
      const newlyRead=new Map(details.map(x=>[x.id,x]))
      // Relay PostgreSQL's JSON verbatim to retain NUMERIC precision and
      // scale for the target's digest check (for example a rating of 4.70).
      const encoded=heads.map(head=>{
        const row=newlyRead.get(head.id)
        return row
          ? '{"id":'+JSON.stringify(row.id)+',"material":'+JSON.stringify(row.material)+',"data":'+row.data_text+'}'
          : JSON.stringify({id:head.id,material:byId.get(head.id).material})
      })
      loaded+=missing.length
      await writer.query('begin')
      try {
        for(const page of splitNationalCaptureRecords(encoded,maxWriterPageBytes)) {
          await writer.query('select private.helpeat_outing_national_capture_page($1,$2,$3)',[release,id,page])
          bytes+=Buffer.byteLength(page)
        }
        await writer.query(`insert into private.helpeat_outing_national_source_stamp(venue,witness,material)
          select id,witness,material from jsonb_to_recordset($1) a(id uuid,witness text,material text)
          on conflict(venue) do update set witness=excluded.witness,material=excluded.material
          where (helpeat_outing_national_source_stamp.witness,helpeat_outing_national_source_stamp.material)
            is distinct from (excluded.witness,excluded.material)`,
        [JSON.stringify(heads.filter(x=>newlyRead.has(x.id)).map(x=>({id:x.id,witness:x.witness,
          material:newlyRead.get(x.id).material})))])
        await writer.query('commit')
      } catch(error) { await writer.query('rollback');throw error }
      examined+=heads.length
    }
    await reader.query('commit')
    if(examined!==source.count) throw Error('Incomplete source roster')
    await writer.query('select private.helpeat_outing_national_seal($1,$2)',[release,id])
    return {release,cutoff:source.cutoff,revision:source.revision,examined,loaded,bytes,ms:performance.now()-started}
  } catch(error) {
    await reader.query('rollback').catch(()=>{})
    if(release) await writer.query(`update private.helpeat_outing_national_release set failure='capture_failed' where id=$1`,[release])
    throw error
  }
}
