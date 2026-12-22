import {readFile} from 'node:fs/promises'
import {renderHostedQualification} from './render-helpeat-outing-night.mjs'

const recipeOnly='https://jyymmmbzfdxyhocucarv.supabase.co'
const controller=new URL('./sql/helpeat-outing-night-immediate.sql',import.meta.url)
const recipeClock=`
create table helpeat_night_now.recipe (
  singleton boolean primary key default true check(singleton),
  step int not null default 1 check(step between 1 and 3),
  status text not null default 'ready',
  started_at timestamptz,
  step_at timestamptz,
  expires_at timestamptz,
  stop_reason text
);
create table helpeat_night_now.dispatch (
  ticket uuid primary key, step int not null, kind text not null, sent_at timestamptz not null,
  request_id bigint not null unique, status int, body jsonb, received_at timestamptz, network_error text
);
create function helpeat_night_now.simulated_local(p_at timestamptz)
returns timestamp language sql stable set search_path='' as $$
  select (date '2026-12-24'+step)::timestamp+(p_at-step_at) from helpeat_night_now.recipe
  where status='running' and p_at>=step_at and p_at<expires_at
$$;
`

function replaceOnce(text,search,substitute){
  const next=text.replace(search,()=>substitute)
  if(next===text) throw Error('Missing isolated recipe template anchor '+search)
  return next
}

async function setup(){
  let sql=(await renderHostedQualification())
    .replaceAll('helpeat_night_qual_base','helpeat_night_now_native')
    .replaceAll('helpeat_night_test_store','helpeat_night_now_store')
    .replaceAll('helpeat_nightly','helpeat_night_now')
    .replace(/public\.helpeat_night_(?!now_native_)/g,'public.helpeat_now_')
    .replaceAll('39724728','39724729')
    .replaceAll('helpeat-outing-night-worker','helpeat-outing-night-recipe')
  const marker='create table helpeat_night_now.settings'
  sql=replaceOnce(sql,marker,recipeClock+'\n'+marker)
  sql=replaceOnce(sql,/create function helpeat_night_now\.night\(p_at timestamptz\)[\s\S]*?\n\$\$;/,`
create function helpeat_night_now.night(p_at timestamptz)
returns date language sql stable set search_path='' as $$
  select case when s::time<time '06:00' then s::date end
  from helpeat_night_now.simulated_local(p_at) s
$$;`)
  sql=replaceOnce(sql,"deadline:=(p_at at time zone 'Asia/Ho_Chi_Minh')::time;",
    'deadline:=helpeat_night_now.simulated_local(p_at)::time;')
  sql=replaceOnce(sql,/perform net\.http_post\(url:=cfg\.endpoint,[\s\S]+?timeout_milliseconds:=45000\);/,`
  insert into helpeat_night_now.dispatch(ticket,step,kind,sent_at,request_id)
  select token,experiment.step,phase,p_at,net.http_post(url:=cfg.endpoint,body:=jsonb_build_object('ticket',token),
    headers:=jsonb_build_object('authorization','Bearer '||secret,'content-type','application/json'),timeout_milliseconds:=45000)
  from helpeat_night_now.recipe experiment where experiment.status='running';`)
  sql=replaceOnce(sql,/create function helpeat_night_now\.collect_source\(integer,timestamptz\)[^\n]*\n/,'')
  return sql+'\n'+await readFile(controller,'utf8')
}

async function worker(){
  let code=(await readFile(new URL('../supabase/functions/helpeat-outing-night-worker/index.ts',import.meta.url),'utf8'))
    .replaceAll("'helpeat_night_","'helpeat_now_")
  code=replaceOnce(code,/function nightlyWindow\(at=new Date\(\)\) \{[\s\S]*?\n\}/,`function nightlyWindow() {
  return Deno.env.get('SUPABASE_URL')?.replace(/\\/$/,'')==='${recipeOnly}'
}`)
  const anchor='  const started=performance.now(),cpu=process.cpuUsage()'
  return replaceOnce(code,anchor,`  if(admission.kind==='venues'&&await rpc<boolean>('helpeat_now_interrupt',ticket)){
    const reserved=await rpc<unknown[]>('helpeat_now_claim',{...ticket,p_release:admission.release,
      p_limit:admission.limit,p_bytes:admission.bytes})
    return Response.json({error:'qualification_interruption',leased:reserved.length,provider_calls:0},{status:503})
  }
`+anchor)
}

const mode=process.argv[2]
if(mode!=='sql'&&mode!=='worker') throw Error('Expected sql or worker')
process.stdout.write(await (mode==='sql'?setup():worker()))
