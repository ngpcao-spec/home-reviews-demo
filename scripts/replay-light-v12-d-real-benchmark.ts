import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { prepare, providerRequest, readSearch, results, validatedChoices, type Catalogue, type PreparedV12 } from '../supabase/functions/_shared/restaurant-light-v12.ts'
import { mentionsOtherCrustaceanD, projectLightV12D, type MenuPublicationD } from '../supabase/functions/_shared/restaurant-light-v12-d.ts'

const [snapshotPath,campaignPath,baselinePath,destination] = process.argv.slice(2)
assert.ok(snapshotPath && campaignPath && baselinePath && destination)
const fromBaseline = (name:string)=>pathToFileURL(resolve(baselinePath,name)).href
const baseline = await import(fromBaseline('restaurant-light-v12.ts')) as typeof import('../supabase/functions/_shared/restaurant-light-v12.ts')
const baselineD = await import(fromBaseline('restaurant-light-v12-d.ts')) as typeof import('../supabase/functions/_shared/restaurant-light-v12-d.ts')
const read = (file:string)=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''))
const sha = (value:string|Buffer)=>createHash('sha256').update(value).digest('hex')
const manifest = read(join(campaignPath,'manifest.json')) as {snapshot_sha256:string;clock_utc:string;
  cases:{pair:number;wish:string;request_context:unknown;variants:{variant:'C'|'D';request_sha256:string}[]}[]}
assert.equal(sha(readFileSync(snapshotPath)),manifest.snapshot_sha256)
const frozen = read(snapshotPath).rows[0] as {catalogue:Catalogue;evidence:MenuPublicationD[]}
const beforeD = baselineD.projectLightV12D(frozen.catalogue,frozen.evidence)
const afterD = projectLightV12D(frozen.catalogue,frozen.evidence)
const beforeByVenue = new Map(beforeD.restaurants.map(venue=>[venue.id,venue]))
const afterByVenue = new Map(afterD.restaurants.map(venue=>[venue.id,venue]))
const now = new Date(manifest.clock_utc)
const serializeProvider = (request:ReturnType<typeof providerRequest>)=>JSON.stringify({...request,service_tier:'default'})
type Candidate = PreparedV12['candidates'][number]
type Output = ReturnType<typeof results>

const cards = (output:Output)=>[...output.main,...output.alternatives]
const summarize = (output:Output)=>cards(output).map(({name,reason,suggestedDishes,opening,unknown})=>
  ({restaurant:name,reason,dishes:suggestedDishes??[],opening,unknown}))

// References are local to each request. Resolve old references by venue ID and
// active menu-association ID, or an unambiguous unchanged label when no ID is available.
function remapDish(before:Candidate,after:Candidate,locale:'vi'|'fr',ref:number):number|null {
  const label = before.input.menu[ref-1]
  if (!label) return null
  const oldItem = beforeByVenue.get(before.card.id)?.culinaryD.menu[locale][ref-1]
  const newer = afterByVenue.get(after.card.id)?.culinaryD.menu[locale] ?? []
  const sameAssociation = oldItem?.label===label && oldItem.dishId ? newer.flatMap((item,index)=>
    item.dishId===oldItem.dishId && item.label===after.input.menu[index] ? [index+1] : []) : []
  if (sameAssociation.length===1) return sameAssociation[0]
  const sameLabel = after.input.menu.flatMap((name,index)=>name===label?[index+1]:[])
  return sameLabel.length===1 ? sameLabel[0] : null
}

const runs = manifest.cases.flatMap(row=>row.variants.map(test=>{
  const id = `${row.pair}-${test.variant}`
  const receipt = read(join(campaignPath,'receipts',`${id}.json`))
  assert.equal(receipt.status,'completed',id)
  const raw = JSON.parse(receipt.report.text)
  const isD = test.variant==='D'
  const options = {refined:true,specialtyD:isD}
  const before = baseline.prepare(isD?beforeD:frozen.catalogue,baseline.readSearch(row.request_context,true),now,'helpeat','menu_v14',options)
  const beforeBody = serializeProvider(baseline.providerRequest(before,'terra','compact_v1'))
  assert.equal(sha(beforeBody),test.request_sha256,id)
  const previousChoices = baseline.validatedChoices(raw,before)
  assert.ok(previousChoices,id)
  const previousOutput = baseline.results(before,previousChoices,'ai')
  const after = prepare(isD?afterD:frozen.catalogue,readSearch(row.request_context,true),now,'helpeat','menu_v14',options)
  const afterBody = serializeProvider(providerRequest(after,'terra','compact_v1'))
  const byId = new Map(after.candidates.map(candidate=>[candidate.card.id,candidate]))
  const dropped: {restaurant:string;dish?:string;reason:string}[] = []
  const renamed: {restaurant:string;before:string;after:string}[] = []
  const remapped = previousChoices.flatMap(choice=>{
    const old = before.candidates.find(candidate=>candidate.id===choice.id)!
    const name = afterByVenue.get(old.card.id)?.name ?? old.card.name
    const current = byId.get(old.card.id)
    if (!current) {
      dropped.push({restaurant:name,reason:'restaurant_no_longer_eligible'})
      for (const ref of choice.dish_refs??[]) dropped.push({restaurant:name,dish:old.input.menu[ref-1],reason:'restaurant_no_longer_eligible'})
      return []
    }
    const dish_refs = (choice.dish_refs??[]).flatMap(ref=>{
      const oldLabel=old.input.menu[ref-1]
      const mapped=remapDish(old,current,after.search.locale,ref)
      if (mapped===null || (after.dCulinary && !current.preferredDishes.includes(mapped))) {
        dropped.push({restaurant:name,dish:oldLabel,reason:mapped===null?'unbound_menu_label':'dish_does_not_meet_request'})
        return []
      }
      const newLabel=current.input.menu[mapped-1]
      if (newLabel!==oldLabel) renamed.push({restaurant:name,before:oldLabel,after:newLabel})
      return [mapped]
    })
    return [{...choice,id:current.id,group:current.group,dish_refs}]
  })
  const nextChoices = validatedChoices({choices:remapped},after)
  assert.ok(nextChoices,id)
  const output = results(after,nextChoices,'ai')
  if (!isD || !after.dCulinary) {
    assert.equal(afterBody,beforeBody,id)
    assert.deepEqual(output,previousOutput,id)
  }
  return {id,wish:row.wish,archive_request_sha256:test.request_sha256,request_equal:afterBody===beforeBody,
    preserved_json:JSON.stringify(output)===JSON.stringify(previousOutput),
    candidates:{before:before.candidates.length,after:after.candidates.length},
    candidates_added:after.candidates.filter(item=>!before.candidates.some(old=>old.card.id===item.card.id)).map(item=>item.card.name),
    candidates_removed:before.candidates.filter(item=>!after.candidates.some(current=>current.card.id===item.card.id)).map(item=>item.card.name),
    restaurants:{before:cards(previousOutput).length,after:cards(output).length},
    dishes:{before:cards(previousOutput).reduce((n,c)=>n+(c.suggestedDishes?.length??0),0),
      after:cards(output).reduce((n,c)=>n+(c.suggestedDishes?.length??0),0)},
    dropped,renamed,before:summarize(previousOutput),after:summarize(output)}
}))

assert.equal(runs.length,10)
const grilled = runs.find(run=>run.id==='2-D')!
assert.ok(grilled.after.some(item=>/Green Home/i.test(item.restaurant)))
assert.ok(grilled.after.some(item=>/Goen/i.test(item.restaurant)))
assert.ok(grilled.after.every(item=>item.dishes.every(dish=>!mentionsOtherCrustaceanD(dish))))
assert.deepEqual(grilled.after.find(item=>/Phở Khói/i.test(item.restaurant))?.dishes,
  ['TÔM SÚ NƯỚNG BƠ TỎI','TÔM SÚ NƯỚNG PHÔ MAI'])
assert.ok(grilled.after.find(item=>/Phở Khói/i.test(item.restaurant))?.unknown.every(note=>!note.includes('bị ẩn')))
const seafood = runs.find(run=>run.id==='1-D')!
assert.equal(seafood.after.filter(item=>item.reason?.includes('đánh giá đã được HOME Reviews phân tích')).length,3)
assert.ok(seafood.after.every(item=>item.dishes.every(dish=>dish!=='Prawn')))
assert.ok(runs.find(run=>run.id==='4-D')?.after[0]?.reason?.includes('đang mở vào lúc 19:00'))
writeFileSync(destination,JSON.stringify({snapshot_sha256:manifest.snapshot_sha256,baseline:'afdeb6f',
  requests_verified:10,new_provider_calls:0,runs},null,2)+'\n')
console.log(JSON.stringify(runs.map(({id,request_equal,candidates,restaurants,dishes,dropped,renamed})=>
  ({id,request_equal,candidates,restaurants,dishes,dropped,renamed}))))
