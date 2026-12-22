import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {sourceDetails} from './helpeat-outing-national-source.mjs'

const read=(file)=>readFile(new URL('./sql/'+file,import.meta.url),'utf8')
const readiness=`(coalesce((select outing_active from private.helpeat_common_rollout),false)
  and exists(select from private.helpeat_common_publication where enabled and terms is not null
    and reconciled_at is not null and reports_reconciled_at is not null)
  and not exists(select from private.helpeat_common_changes where mask & 7 > 0 or report_error is not null))`
const projection=sourceDetails
  .replace('$1::jsonb','p_selected')
  .replace(/select id,body::text as data_text,.*\n\s+from data order by id$/, 'select id,body from data order by id')

const syntheticSource=`
create function helpeat_nightly.collect_source(integer,timestamptz) returns int language sql set search_path='' as $$select 0$$;
create function helpeat_nightly.source_dictionary() returns jsonb language sql set search_path='' as $$select '[]'::jsonb$$;
revoke all on all functions in schema helpeat_nightly from public,anon,authenticated,service_role;
`

export async function renderNight(profile){
  if(!['production','local','local-source','test'].includes(profile)) throw Error('Unknown nightly SQL profile')
  const isolated=profile==='test'
  const liveSource=profile==='production'||profile==='local-source'
  const prefix=isolated?'public.helpeat_night_qual_base_':'public.helpeat_outing_national_'
  const source=liveSource
    ?(await read('helpeat-outing-night-source.sql')).replace('__SOURCE_DETAILS__',()=>projection)
    :syntheticSource
  const kernel=(await read('helpeat-outing-night.sql'))
    .replaceAll('__NATIONAL__',isolated?'helpeat_night_qual_base':'private')
    .replaceAll('__STORAGE__',isolated?'helpeat_night_test_store':'helpeat_regional_storage')
    .replaceAll('__CLAIM__',prefix+'claim')
    .replaceAll('__PROOFS__',prefix+'proofs')
    .replaceAll('__FINISH__',prefix+'finish')
    .replaceAll('__BOOTSTRAP_READY__',liveSource?readiness:'true')
    .replaceAll('__SWITCH_LOCK__',isolated?'39724728':'39724702')
  const marker='create function public.helpeat_night_authorize'
  const sql=kernel.replace(marker,()=>source+'\n'+marker)
  if(/__[A-Z_]+__/.test(sql)||projection.includes('$1::jsonb')||projection.includes('as data_text')){
    throw Error('Unresolved nightly SQL template')
  }
  return sql
}

export async function renderHostedQualification(){
  const native=(await readFile(new URL('../supabase/migrations/20261221120330_helpeat_outing_national_catalogue.sql',import.meta.url),'utf8'))
    .replace('begin;',`begin;
create schema helpeat_night_qual_base;
revoke all on schema helpeat_night_qual_base from public,anon,authenticated,service_role;`)
    .replaceAll('private.helpeat_outing_national_','helpeat_night_qual_base.helpeat_outing_national_')
    .replaceAll('public.helpeat_outing_national_','public.helpeat_night_qual_base_')
    .replaceAll('public.establishments','helpeat_qualification_abcd.establishments')
    .replaceAll('private.restaurant_dishes','helpeat_qualification_abcd.restaurant_dishes')
    .replace("n.nspname in ('public','private') and p.proname like 'helpeat_outing_national_%'",
      "(n.nspname='helpeat_night_qual_base' and p.proname like 'helpeat_outing_national_%') or "+
      "(n.nspname='public' and p.proname like 'helpeat_night_qual_base_%')")
  const manifest=(await read('helpeat-outing-storage.sql')).replaceAll('helpeat_regional_storage','helpeat_night_test_store')
  return native+'\n'+manifest+'\n'+await renderNight('test')+"\nnotify pgrst,'reload schema';\n"
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const profile=process.argv[2]
  process.stdout.write(profile==='hosted-qualification'?await renderHostedQualification():await renderNight(profile))
}
