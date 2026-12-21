import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {prepareRegionalOutingDetail,type RestaurantSource} from '../supabase/functions/_shared/restaurant-light-v12.ts'
import type {NationalIndexRow} from '../supabase/functions/_shared/restaurant-light-v12-national-read.ts'
import {fragmentFormat} from '../supabase/functions/_shared/restaurant-light-v12-regional-v2.ts'

type Locale='vi'|'fr'
type Kind='index'|'discovery'|'detail'
type Size={sha:string;jsonBytes:number;gzipBytes:number}
type Chunk={witness:string;locale:Locale;kind:Kind;tile:string;ids:string[];asset:Size}
export type Version={venue:string;version:string;tile:string;parts:Record<string,string>}
type BuildOptions={versions:Version[];previous?:Chunk[];
  read:(kind:Kind,locale:Locale,versions:Version[])=>Promise<[string,unknown][]>;
  store:(asset:Size,data:Uint8Array)=>Promise<void>|void}

const digest=(value:string|Uint8Array)=>createHash('sha256').update(value).digest('hex')
const kinds=['index','discovery','detail'] as const
const locales=['vi','fr'] as const
const caseLocale=(locale:Locale)=>locale==='vi'?'Vi':'Fr'

function selectedParts(kind:Kind,locale:Locale,parts:Record<string,string>) {
  if(kind==='detail') return ['core','menu','images','rating','reports'+caseLocale(locale)].map(key=>parts[key])
  return [parts[kind+caseLocale(locale)]]
}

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

export async function buildRegionalFragments({versions,previous=[],read,store}:BuildOptions) {
  const tiles=new Map<string,Version[]>()
  const known=new Map(previous.map(part=>[part.witness,part.asset]))
  for(const version of versions) {
    const rows=tiles.get(version.tile)??[]
    rows.push(version)
    tiles.set(version.tile,rows)
  }
  const counts={built:0,reused:0,compressedBytes:0,expandedBytes:0}
  const chunks:Chunk[]=[]
  const entries=new Map<string,{locale:Locale;venue:string;index?:string;discovery?:string;detail?:string}>()

  async function prepare(kind:Kind,locale:Locale,tile:string,rows:Version[]):Promise<void> {
    const ids=rows.map(r=>r.venue)
    const source=rows.map(r=>[r.venue,...selectedParts(kind,locale,r.parts)])
    if(source.some(fields=>fields.some(value=>!value))) throw Error('fragment_source_incomplete')
    const witness=digest(JSON.stringify([fragmentFormat,kind,locale,tile,source]))
    let asset=known.get(witness)
    if(!asset) {
      const raw=await read(kind,locale,rows)
      if(raw.length!==rows.length || raw.some(([id],at)=>id!==ids[at])) throw Error('fragment_source_mismatch')
      const records=raw.map(([id,item]):[string,unknown]=>{
        const value=kind==='detail'?prepareRegionalOutingDetail(item as RestaurantSource):item as NationalIndexRow['body']
        assertShareable(value)
        return [id,value]
      })
      const payload=JSON.stringify({format:fragmentFormat,kind,rows:records})
      const jsonBytes=Buffer.byteLength(payload)
      if(jsonBytes>6*1_048_576) {
        if(rows.length===1) throw Error('venue_fragment_too_large')
        const middle=Math.ceil(rows.length/2)
        await prepare(kind,locale,tile,rows.slice(0,middle))
        await prepare(kind,locale,tile,rows.slice(middle))
        return
      }
      const packed=gzipSync(payload)
      if(packed.byteLength>2*1_048_576) throw Error('compressed_fragment_too_large')
      asset={sha:digest(packed),jsonBytes,gzipBytes:packed.byteLength}
      await store(asset,packed)
      known.set(witness,asset)
      counts.built++
    } else counts.reused++
    counts.compressedBytes+=asset.gzipBytes
    counts.expandedBytes+=asset.jsonBytes
    chunks.push({witness,locale,kind,tile,ids,asset})
    for(const venue of ids){
      const key=locale+':'+venue
      const entry=entries.get(key)??{locale,venue}
      if(entry[kind]) throw Error('duplicate_venue_fragment')
      entry[kind]=asset.sha
      entries.set(key,entry)
    }
  }

  for(const [tile,list] of [...tiles].sort(([a],[b])=>a.localeCompare(b))) {
    const rows=list.sort((a,b)=>a.venue.localeCompare(b.venue))
    for(const locale of locales) for(const kind of kinds){
      const size=kind==='detail'?256:384
      for(let i=0;i<rows.length;i+=size) await prepare(kind,locale,tile,rows.slice(i,i+size))
    }
  }
  if(entries.size!==versions.length*locales.length||[...entries.values()].some(entry=>kinds.some(k=>!entry[k]))) {
    throw Error('incomplete_bilingual_manifest')
  }
  return {chunks,entries:[...entries.values()],counts}
}
