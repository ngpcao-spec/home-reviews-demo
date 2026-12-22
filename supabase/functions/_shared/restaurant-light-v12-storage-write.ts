import {createHash} from 'node:crypto'
import type {AssetSize} from './restaurant-light-v12-fragment-build.ts'

const bucketName=/^[a-z0-9][a-z0-9-]{1,62}$/

export function storageWriter(base:string,key:string,bucket:string) {
  const origin=new URL(base)
  if(origin.protocol!=='https:'||origin.username||origin.password||origin.port||!bucketName.test(bucket)||!key) {
    throw Error('Configure the private catalogue Storage writer')
  }
  const headers={apikey:key,authorization:'Bearer '+key}
  return async (asset:AssetSize,bytes:Uint8Array<ArrayBuffer>)=>{
    const url=new URL('/storage/v1/object/'+bucket+'/v2/'+asset.sha+'.gz',origin)
    const write=await fetch(url,{headers:{...headers,'content-type':'application/gzip','x-upsert':'false','cache-control':'max-age=86400'},
      body:bytes,method:'POST',signal:AbortSignal.timeout(15000),redirect:'error'})
    if(write.ok) { await write.body?.cancel();return }
    await write.body?.cancel()
    if(![400,409].includes(write.status)) throw Error('catalogue_upload_http_'+write.status)
    const existing=await fetch(url,{headers,signal:AbortSignal.timeout(15000),redirect:'error'})
    if(!existing.ok||!existing.body) throw Error('catalogue_object_http_'+existing.status)
    const hash=createHash('sha256')
    let length=0
    for await(const part of existing.body) {
      length+=part.byteLength
      if(length>asset.gzipBytes) throw Error('catalogue_object_length')
      hash.update(part)
    }
    if(length!==asset.gzipBytes||hash.digest('hex')!==asset.sha) throw Error('catalogue_object_digest')
  }
}
