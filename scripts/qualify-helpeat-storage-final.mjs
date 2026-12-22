import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {gzipSync} from 'node:zlib'

const [operation,output,credentialFile]=process.argv.slice(2)
assert(['search','seed-cleanup','cleanup'].includes(operation)&&output&&credentialFile)
const config=JSON.parse(await readFile(credentialFile,'utf8'))
const id='jyymmmbzfdxyhocucarv'
assert.equal(config.project,id)
assert(config.worker.length>=32)
const root='https://'+id+'.supabase.co/functions/v1/'
const headers={authorization:'Bearer '+config.worker,'content-type':'application/json'}
const privateRoute=root+'helpeat-storage-final-test'
const source='a34226b0-c72b-4b78-a235-33f9d51c0bd3'
const opening={client:'helpeat',action:'search',mode:'zone',zone:'Hồ Chí Minh',party:2,locale:'vi',moment:'dinner',
  visitDateTime:'2026-12-23T19:00',wish:'Nhà hàng ấm cúng'}

async function request(input,auth=true,route=privateRoute){
  const res=await fetch(route,{method:'POST',headers:auth?headers:{'content-type':'application/json'},
    body:JSON.stringify(input),redirect:'error',signal:AbortSignal.timeout(25000)})
  const data=await res.json().catch(()=>null)
  return {status:res.status,simulated:res.headers.get('x-helpeat-qualification')==='simulated-terra',data}
}

const cards=result=>[...result.data.main,...result.data.alternatives]
const valid=result=>result.status===200&&result.simulated&&result.data.cataloguePublication===source
const summaries=[]
function capture(name,result,passed){
  summaries.push({name,passed,status:result.status,source:result.data?.source,version:result.data?.cataloguePublication,
    count:result.data?.main?.length===undefined?undefined:cards(result).length,moment:result.data?.moment,error:result.data?.error})
  assert(passed,`${name} HTTP ${result.status} ${result.data?.error??result.data?.source??''}`)
}

if(operation==='search'){
  const anonymous=await request(opening,false)
  capture('Accès sans autorisation',anonymous,anonymous.status===401)
  const one=await request(opening)
  capture('Recherche E avec Terra simulé et heure vietnamienne',one,valid(one)&&one.data.source==='ai'&&one.data.more
    &&cards(one).length>0&&one.data.moment.includes('19:00'))
  const seen=cards(one).map(venue=>venue.id)
  const placeIds=cards(one).map(venue=>venue.placeId).filter(Boolean)
  const two=await request({...opening,cataloguePublication:source,seen,seenPlaceIds:placeIds})
  capture('Recherche supplémentaire sur la même publication',two,valid(two)&&two.data.source==='ai'&&cards(two).length>0
    &&two.data.moment===one.data.moment&&cards(two).every(venue=>!seen.includes(venue.id)&&!placeIds.includes(venue.placeId)))
  const three=await request({...opening,cataloguePublication:source,seen:[...seen,...cards(two).map(venue=>venue.id)],
    seenPlaceIds:[...placeIds,...cards(two).map(venue=>venue.placeId).filter(Boolean)]})
  const earlier=new Set([...seen,...cards(two).map(venue=>venue.id)])
  capture('Exclusions cumulatives',three,valid(three)&&three.data.moment===one.data.moment&&cards(three).length>0
    &&cards(three).every(venue=>!earlier.has(venue.id)))
  const fr=await request({...opening,locale:'fr',wish:'Restaurant chaleureux'})
  capture('Publication FR et VI',fr,valid(fr)&&fr.data.source==='ai'&&cards(fr).length>0)
  const gps=await request({...opening,mode:'gps',zone:'',origin:{latitude:10.75,longitude:106.75},wish:'Tôm nướng'})
  capture('Position GPS de recette et menu V14',gps,valid(gps)&&gps.data.source==='ai'&&cards(gps).some(venue=>
    venue.coordinates&&venue.suggestedDishes.length>0))
  const closed=await request({...opening,visitDateTime:'2026-12-23T04:30',moment:'custom'})
  capture('Heure personnalisée',closed,valid(closed)&&closed.data.moment.includes('04:30'))
  const empty=await request({...opening,zone:'Zone de recette sans restaurants'})
  capture('Aucun candidat et fin des recherches supplémentaires',empty,valid(empty)&&empty.data.source==='presel'
    &&cards(empty).length===0&&!empty.data.more)
  const missingPin=await request({...opening,seen,seenPlaceIds:placeIds})
  capture('Continuation sans identifiant de publication',missingPin,missingPin.status===409&&missingPin.data.error==='outingRefreshResults')
  await writeFile(path.join(output,'search-api.json'),JSON.stringify({at:new Date().toISOString(),checks:summaries},null,2)+'\n')
  console.log(JSON.stringify(summaries))
} else if(operation==='seed-cleanup'){
  const assets=[]
  for(let index=1;index<=5;index++){
    const bytes=gzipSync(JSON.stringify({rehearsal:'storage-final-20261224',disposable:index}))
    const sha=createHash('sha256').update(bytes).digest('hex')
    const res=await fetch(root+'helpeat-regional-v2-staging?stage=asset&sha='+sha,{method:'POST',
      headers:{...headers,'content-type':'application/gzip','content-length':String(bytes.length)},body:bytes,
      redirect:'error',signal:AbortSignal.timeout(15000)})
    await res.body?.cancel()
    assert([200,201].includes(res.status),`Fixture Storage HTTP ${res.status}`)
    assets.push({sha,bytes:bytes.length,status:res.status})
  }
  await writeFile(path.join(output,'cleanup-assets.json'),JSON.stringify(assets,null,2)+'\n')
  console.log(JSON.stringify(assets))
} else {
  const batches=[]
  for(const expected of [2,2,1,0]){
    const result=await request({},true,privateRoute+'?operation=cleanup')
    assert.equal(result.status,200)
    assert.equal(result.data.claimed,expected)
    assert.equal(result.data.removed,expected)
    batches.push(result.data)
  }
  await writeFile(path.join(output,'cleanup-batches.json'),JSON.stringify(batches,null,2)+'\n')
  console.log(JSON.stringify(batches))
}
