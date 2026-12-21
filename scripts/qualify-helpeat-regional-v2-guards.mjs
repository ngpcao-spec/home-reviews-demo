import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'

const [output,credentialFile,pgEntry,caFile,profile]=process.argv.slice(2)
assert(output&&credentialFile&&pgEntry&&caFile)
assert(profile===undefined||profile==='storage-edge')
const storageEdge=profile==='storage-edge'
const cfg=JSON.parse(await fs.readFile(credentialFile,'utf8'))
const project='jyymmmbzfdxyhocucarv'
assert.equal(cfg.project,project)
const {default:pg}=await import(pathToFileURL(pgEntry).href)
const client=new pg.Client({host:'aws-0-ap-southeast-1.pooler.supabase.com',port:5432,database:'postgres',
  user:'helpeat_qualification_loader.'+project,password:cfg.databasePassword,ssl:{rejectUnauthorized:true,ca:await fs.readFile(caFile,'utf8')},
  statement_timeout:5000,application_name:'Helpeat regional V2 isolated guard validation'})
const options=storageEdge?['storage-edge']:['postgres','storage']
const input={party:2,locale:'vi',mode:'zone',zone:'Hồ Chí Minh',origin:null,seen:[],wish:'Nhà hàng ấm cúng',
  moment:'dinner',visitDateTime:'2026-12-22T19:00'}
const guards=[]
const filename=path.join(output,'hosted-guards.json')

function windowOpen(){
  const now=new Date()
  const minute=now.getUTCHours()*60+now.getUTCMinutes()
  assert(minute<16*60+24||minute>=17*60+12,'protected_night_window')
}

async function test(backend,search=input,baseline=false){
  windowOpen()
  const slug=backend==='storage-edge'&&!baseline?'helpeat-storage-edge-qualification':'helpeat-regional-v2-'+(baseline?'staging':backend)
  const response=await fetch('https://'+project+'.supabase.co/functions/v1/'+slug,{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(22000),
    headers:{authorization:'Bearer '+cfg.worker,'content-type':'application/json'},
    body:JSON.stringify({volume:1000,cache:'memory',search,baseline})})
  const r=await response.json().catch(()=>null)
  return {backend,status:response.status,ids:r?.candidate_ids,digest:r?.prompt_sha256,visible:r?.visible_sha256,
    hits:r?.cache_hits,joins:r?.cache_joins,provider_calls:r?.provider_calls,error:r?.error}
}

function same(a,b){
  return a.status===200&&b.status===200&&a.provider_calls===0&&b.provider_calls===0&&a.digest===b.digest&&
    a.visible===b.visible&&JSON.stringify(a.ids)===JSON.stringify(b.ids)
}

await client.connect()
try {
  const {rows:[identity]}=await client.query(`select project_ref,(select count(*)::int from helpeat_qualification_abcd.establishments
    where active) as shadow from private.helpeat_test_identity`)
  assert.deepEqual(identity,{project_ref:project,shadow:1000})
  async function compare(label,{target,search,reference,changed=false}={}) {
    const legacy=reference??await test('postgres',search,true)
    const comparisons=[]
    for(const backend of options) comparisons.push(await test(backend,search))
    const equivalent=comparisons.every(result=>same(result,legacy))
    const omitted=!target||[legacy,...comparisons].every(r=>!r.ids?.includes(target))
    const expectedChange=!changed||legacy.digest!==initial.digest
    const evidence={label,equivalent,omitted,expectedChange,results:[legacy,...comparisons]}
    guards.push(evidence)
    await fs.writeFile(filename,JSON.stringify({at:new Date().toISOString(),project,guards,restored:false},null,2)+'\n')
    assert(equivalent&&omitted&&expectedChange,label)
    return legacy
  }
  const initial=await compare('base chaude')
  const first=initial.ids[0]
  assert.match(first,/^[a-f0-9-]{36}$/)
  windowOpen()
  const toggle=await client.query('update helpeat_qualification_abcd.establishments set active=false where id=$1 and active returning id',[first])
  assert.equal(toggle.rowCount,1)
  try {await compare('désactivation derrière le cache',{target:first})}
  finally {await client.query('update helpeat_qualification_abcd.establishments set active=true where id=$1 and not active',[first])}

  windowOpen()
  const removed=await client.query('insert into helpeat_qualification_abcd.helpeat_outing_national_withdrawn values($1) on conflict do nothing returning venue',[first])
  assert.equal(removed.rowCount,1)
  try {await compare('retrait d’accès derrière le cache',{target:first})}
  finally {await client.query('delete from helpeat_qualification_abcd.helpeat_outing_national_withdrawn where venue=$1',[first])}

  const {rows:[dish]}=await client.query(`select v.scope,a.dish_id from helpeat_qualification_abcd.helpeat_outing_national_version v
    cross join lateral unnest(v.dishes) a(dish_id) where v.venue=$1 and v.labels ? a.dish_id::text order by a.dish_id limit 1`,[first])
  assert(dish)
  windowOpen()
  const edited=await client.query("insert into helpeat_qualification_abcd.restaurant_dishes(scope,dish_id,origin,enabled) values($1,$2,'manual',false) on conflict do nothing returning scope",[dish.scope,dish.dish_id])
  assert.equal(edited.rowCount,1)
  try {await compare('plat invalidé derrière le cache',{changed:true})}
  finally {await client.query("delete from helpeat_qualification_abcd.restaurant_dishes where scope=$1 and dish_id=$2 and origin='manual' and not enabled",[dish.scope,dish.dish_id])}
  await compare('restauration de la copie',{reference:initial})

  const perRequest=[{...input,seen:[first],seenPlaceIds:['qualification-'+(Number(first.split('-').at(-1))-1)]},
    {...input,party:6,seen:[initial.ids[1]]}]
  const references=[]
  for(const search of perRequest) references.push(await test('postgres',search,true))
  for(const mode of options) {
    const results=await Promise.all(perRequest.map(search=>test(mode,search)))
    const equivalent=results.every((r,i)=>same(r,references[i]))
    const independent=results[0].digest!==results[1].digest&&results.every((r,i)=>!r.ids.includes(perRequest[i].seen[0]))
    guards.push({label:'critères privés simultanés',mode,equivalent,independent,results})
    assert(equivalent&&independent)
  }
  const {rows:[after]}=await client.query(`select (select count(*)::int from helpeat_qualification_abcd.establishments where active) as active,
    (select count(*)::int from helpeat_qualification_abcd.helpeat_outing_national_withdrawn) as withdrawn,
    (select count(*)::int from helpeat_qualification_abcd.restaurant_dishes where origin='manual' and not enabled) as invalid`)
  assert.deepEqual(after,{active:1000,withdrawn:0,invalid:0})
  await fs.writeFile(filename,JSON.stringify({at:new Date().toISOString(),project,guards,restored:true},null,2)+'\n')
  console.log(JSON.stringify({count:guards.length,restored:true}))
}finally {await client.end()}
