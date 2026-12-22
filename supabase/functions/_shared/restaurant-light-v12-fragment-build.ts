import {createHash} from 'node:crypto'
import {Buffer} from 'node:buffer'
import {gzipSync} from 'node:zlib'
import {prepareRegionalOutingDetail,type RestaurantSource} from './restaurant-light-v12.ts'
import {detailFragmentFormat,fragmentFormat} from './restaurant-light-v12-regional-v2.ts'

export type Locale='vi'|'fr'
export type Kind='index'|'discovery'|'detail'
export type AssetSize={sha:string;jsonBytes:number;gzipBytes:number}
export const digest=(value:string|Uint8Array)=>createHash('sha256').update(value).digest('hex')

function assertShareable(value:unknown) {
  const pending=[value]
  while(pending.length) {
    const item=pending.pop()
    if(typeof item!=='object'||item===null) continue
    for(const [name,child] of Object.entries(item)){
      if(/^(contact|phone|email|user_id|author_id|review_id|source_bindings|evidence_bindings|reportSheets|user_location)$/i.test(name)){
        throw Error('private_field_in_fragment:'+name)
      }
      if(typeof child==='string' && /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/u.test(child)) throw Error('email_in_fragment')
      if(child!==null&&typeof child==='object') pending.push(child)
    }
  }
}

export function packRegionalFragment(kind:Kind,source:[string,unknown][],packedDetails:boolean) {
  const records=source.map(([id,item]):[string,unknown]=>{
    const value=kind==='detail'?prepareRegionalOutingDetail(item as RestaurantSource):item
    assertShareable(value)
    return [id,value]
  })
  const payload=kind==='detail'&&packedDetails?detailFragmentFormat+'\n'+records.map(([id,item])=>id+'\t'+JSON.stringify(item)+'\n').join('')
    :JSON.stringify({format:fragmentFormat,kind,rows:records})
  const jsonBytes=Buffer.byteLength(payload)
  const packed=jsonBytes<=6*1_048_576?gzipSync(payload):null
  if(!packed||packed.byteLength>2*1_048_576) return null
  return {packed,asset:{sha:digest(packed),jsonBytes,gzipBytes:packed.byteLength}}
}
