import {gzipSync} from 'node:zlib'
import {describe,expect,it,vi} from 'vitest'
import {detailFragmentFormat,fragmentDigest,RegionalFragmentCache} from '../../supabase/functions/_shared/restaurant-light-v12-regional-v2.ts'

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
