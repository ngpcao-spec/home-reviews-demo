import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'

const [output,credentialFile,driver,certificate]=process.argv.slice(2)
assert(output&&credentialFile&&driver&&certificate)
const config=JSON.parse(await readFile(credentialFile,'utf8'))
const project='jyymmmbzfdxyhocucarv'
assert.equal(config.project,project)
const {default:pg}=await import(pathToFileURL(driver).href)
const client=new pg.Client({host:'aws-0-ap-southeast-1.pooler.supabase.com',port:5432,database:'postgres',
  user:'helpeat_qualification_loader.'+project,password:config.databasePassword,
  ssl:{rejectUnauthorized:true,ca:await readFile(certificate,'utf8')},statement_timeout:5000,
  application_name:'Helpeat Storage final guard checks'})
const search={client:'helpeat',action:'search',mode:'zone',zone:'Hồ Chí Minh',party:2,locale:'vi',
  moment:'dinner',visitDateTime:'2026-12-23T19:00',wish:'Nhà hàng ấm cúng'}
const checks=[]

async function lookup(wish) {
  const reply=await fetch('https://'+project+'.supabase.co/functions/v1/helpeat-storage-final-test',{method:'POST',
    headers:{authorization:'Bearer '+config.worker,'content-type':'application/json'},body:JSON.stringify({...search,wish}),
    signal:AbortSignal.timeout(20000),redirect:'error'})
  assert.equal(reply.status,200)
  assert.equal(reply.headers.get('x-helpeat-qualification'),'simulated-terra')
  const result=await reply.json()
  assert.equal(result.cataloguePublication,'a34226b0-c72b-4b78-a235-33f9d51c0bd3')
  return [...result.main,...result.alternatives]
}

await client.connect()
try {
  const {rows:[scope]}=await client.query(`select project_ref,
    (select count(*)::int from helpeat_qualification_abcd.establishments where active) active
    from private.helpeat_test_identity`)
  assert.deepEqual(scope,{project_ref:project,active:1000})
  const original=await lookup(search.wish)
  assert(original.length>0)
  const id=original[0].id
  const hidden=await client.query(`update helpeat_qualification_abcd.establishments set active=false where id=$1 and active returning id`,[id])
  assert.equal(hidden.rowCount,1)
  try {
    assert((await lookup(search.wish)).every(venue=>venue.id!==id))
    checks.push({kind:'désactivation immédiate',passed:true})
  } finally {await client.query('update helpeat_qualification_abcd.establishments set active=true where id=$1',[id])}

  const withdrawn=await client.query(`insert into helpeat_qualification_abcd.helpeat_outing_national_withdrawn values($1)
    on conflict do nothing returning venue`,[id])
  assert.equal(withdrawn.rowCount,1)
  try {
    assert((await lookup(search.wish)).every(venue=>venue.id!==id))
    checks.push({kind:'retrait d’accès immédiat',passed:true})
  } finally {await client.query('delete from helpeat_qualification_abcd.helpeat_outing_national_withdrawn where venue=$1',[id])}

  const cooked=await lookup('Tôm nướng')
  const dish=cooked.find(venue=>venue.suggestedDishes.length)
  assert(dish,'A documented menu item is needed to exercise revocation')
  const key=dish.suggestedDishes[0].normalize('NFC').toLowerCase()
  const {rows:[reference]}=await client.query(`select v.scope,x.key::uuid dish_id from helpeat_qualification_abcd.helpeat_outing_national_version v
    cross join lateral jsonb_each(v.labels) x where v.venue=$1 and x.value ? $2 order by v.id desc limit 1`,[dish.id,key])
  assert(reference,'Cannot resolve the displayed dish to its fixture source')
  const set=await client.query(`insert into helpeat_qualification_abcd.restaurant_dishes(scope,dish_id,origin,enabled)
    values($1,$2,'manual',false) on conflict do nothing returning dish_id`,[reference.scope,reference.dish_id])
  assert.equal(set.rowCount,1)
  try {
    const updated=await lookup('Tôm nướng')
    assert(updated.every(venue=>venue.id!==dish.id||!venue.suggestedDishes.includes(dish.suggestedDishes[0])))
    checks.push({kind:'invalidation immédiate du plat',passed:true,example:dish.suggestedDishes[0]})
  } finally {await client.query(`delete from helpeat_qualification_abcd.restaurant_dishes
    where scope=$1 and dish_id=$2 and origin='manual' and not enabled`,[reference.scope,reference.dish_id])}
  assert.deepEqual((await lookup('Tôm nướng')).map(venue=>[venue.id,venue.suggestedDishes]),
    cooked.map(venue=>[venue.id,venue.suggestedDishes]))
  checks.push({kind:'fixture restaurée',passed:true})
  await writeFile(path.join(output,'final-guards.json'),JSON.stringify(checks,null,2)+'\n')
  console.log(JSON.stringify(checks))
}finally {await client.end()}
