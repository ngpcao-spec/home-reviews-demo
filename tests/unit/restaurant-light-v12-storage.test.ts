import {gzipSync} from 'node:zlib'
import {describe,expect,it,vi} from 'vitest'
import {detailFragmentFormat,fragmentDigest,RegionalFragmentCache} from '../../supabase/functions/_shared/restaurant-light-v12-regional-v2.ts'
import {packRegionalFragment} from '../../supabase/functions/_shared/restaurant-light-v12-fragment-build.ts'
import {nationalOutingCompatibility,prepareNationalVenue} from '../../supabase/functions/_shared/restaurant-light-v12-national.ts'
import {readStoredNationalOutingE} from '../../supabase/functions/_shared/restaurant-light-v12-storage-read.ts'
import {readSearch,type RestaurantSource} from '../../supabase/functions/_shared/restaurant-light-v12.ts'

const venue='00000000-0000-4000-8000-000000000001'
const other='00000000-0000-4000-8000-000000000002'
const noPostgres=async()=>{throw Error('Unexpected SQL payload read')}

async function fixture() {
  const value={label:'Tôm nướng',evidence:['Món chính', 'Avis récent']}
  const text=`${detailFragmentFormat}\n${venue}\t${JSON.stringify(value)}\n${other}\t{"other":true}\n`
  const bytes=gzipSync(text)
  return {value,bytes,ref:[await fragmentDigest(bytes),Buffer.byteLength(text),bytes.length] as [string,number,number]}
}

describe('Immutable outing Storage fragments',()=>{
  it('records fragment reads and SQL through the live invalidation check',async()=>{
    const restaurant:RestaurantSource={id:venue,name:'Bếp Nha Trang',address:'Nha Trang',zones:['Nha Trang'],
      point:{latitude:12.24,longitude:109.19},menu:[{name:'Tôm nướng'}]}
    const prepared=prepareNationalVenue({venue:restaurant,organization:other,scope:venue,dishes:[],reportsFr:[],evidence:[]})
    const index=packRegionalFragment('discovery',[[venue,prepared.parts.discoveryVi]],true)!
    const detail=packRegionalFragment('detail',[[venue,restaurant]],true)!
    const fragments=[index,detail]
    const refs=fragments.map(({asset})=>[asset.sha,asset.jsonBytes,asset.gzipBytes])
    const http=vi.fn(async (url:URL|RequestInfo)=>{
      const endpoint=String(url).split('/').at(-1)!
      if(endpoint==='helpeat_regional_storage_meta') return Response.json({
        revision:1,publication:other,compatibility:nationalOutingCompatibility,items:[[venue,0,1,null]],refs,
        lexicon:{terms:[],dishTerms:[],categoryLabels:[],zones:['Nha Trang']},sql_ms:2,
      })
      if(endpoint==='helpeat_regional_storage_contacts') return Response.json({contacts:[[venue,null]],sql_ms:3})
      if(endpoint==='helpeat_outing_storage_check_timed') return Response.json({valid:false,sql_ms:5})
      const fragment=fragments.find(({asset})=>endpoint===asset.sha+'.gz')
      if(!fragment) throw Error('Unexpected request to '+endpoint)
      return new Response(Uint8Array.from(fragment.packed))
    })
    const record=vi.fn()
    const now=new Date('2026-12-22T09:00:00Z')
    const search=readSearch({party:2,locale:'vi',zone:'Nha Trang',mode:'zone',wish:'',
      moment:'dinner',visitDateTime:'2026-12-22T19:00'},true,true)
    const result=await readStoredNationalOutingE('https://outings.invalid','test','test-bucket',
      search,()=>now,{pin:null,received:now},record,http)
    expect(result.prepared.candidates.map(item=>item.card.id)).toEqual([venue])
    expect(record).toHaveBeenLastCalledWith(expect.objectContaining({
      source:'storage',publication:other,sql_ms:5,storage_bytes:index.asset.gzipBytes+detail.asset.gzipBytes,
    }))
    await expect(result.verify()).rejects.toThrow('outingRefreshResults')
    const last=record.mock.lastCall![0]
    expect(last).toMatchObject({source:'storage',publication:other,sql_ms:10})
    expect(last.storage_ms).toBeGreaterThanOrEqual(0)
    expect(last.bytes).toBeGreaterThan(last.storage_bytes)
    expect(String(http.mock.lastCall![0])).toContain('/helpeat_outing_storage_check_timed')
  })

  it('shares one pending download on a fresh worker and deserializes only the selected restaurant',async()=>{
    const {ref,bytes,value}=await fixture()
    const cache=new RegionalFragmentCache()
    let complete:(data:Uint8Array)=>void=()=>{throw Error('Download not started')}
    const download=vi.fn(()=>new Promise<Uint8Array>(resolve=>{complete=resolve}))
    const trace=vi.fn()
    const a=cache.get([ref,ref],noPostgres,true,trace,download)
    const b=cache.get([ref],noPostgres,true,trace,download)
    await Promise.resolve()
    expect(download).toHaveBeenCalledTimes(1)
    complete(bytes)
    const [first,second]=await Promise.all([a,b])
    expect([first.misses,second.joins]).toEqual([1,1])
    const fragment=first.documents.get(ref[0])!
    expect(second.documents.get(ref[0])).toBe(fragment)
    expect(trace.mock.calls.filter(call=>call[0]==='detail_rows_parsed')).toHaveLength(0)
    expect(fragment.read(venue,trace)).toEqual(value)
    expect(fragment.read(venue,trace)).toEqual(value)
    expect(trace.mock.calls.filter(call=>call[0]==='detail_rows_parsed')).toHaveLength(1)
    expect((await cache.get([ref],noPostgres,true,trace,download)).hits).toBe(1)
    expect(download).toHaveBeenCalledTimes(1)
    expect(cache.inFlightWeight).toBe(0)
  })

  it('keeps bypass reads out of the memory cache and respects the cache budget',async()=>{
    const {ref,bytes}=await fixture()
    const cache=new RegionalFragmentCache(10)
    const download=vi.fn(async()=>bytes)
    await cache.get([ref],noPostgres,false,()=>{},download)
    await cache.get([ref],noPostgres,true,()=>{},download)
    expect(cache.cachedWeight).toBe(0)
    expect(cache.cachedCount).toBe(0)
    expect(download).toHaveBeenCalledTimes(2)
  })

  it('rejects a corrupted object without poisoning subsequent reads',async()=>{
    const {ref,bytes}=await fixture()
    const cache=new RegionalFragmentCache()
    const damaged=Buffer.from(bytes)
    damaged[0]^=1
    await expect(cache.get([ref],noPostgres,true,()=>{},async()=>damaged)).rejects.toThrow('invalid_fragment_digest')
    expect(cache.cachedCount).toBe(0)
    expect(cache.inFlightWeight).toBe(0)
    const retry=await cache.get([ref],noPostgres,true,()=>{},async()=>bytes)
    expect(retry.misses).toBe(1)
    expect(cache.cachedCount).toBe(1)
  })
})
