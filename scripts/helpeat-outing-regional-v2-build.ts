import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {prepareRegionalOutingDetail,type RestaurantSource} from '../supabase/functions/_shared/restaurant-light-v12.ts'
import type {NationalIndexRow} from '../supabase/functions/_shared/restaurant-light-v12-national-read.ts'
import {detailFragmentFormat,fragmentFormat} from '../supabase/functions/_shared/restaurant-light-v12-regional-v2.ts'

type Locale='vi'|'fr'
type Kind='index'|'discovery'|'detail'
export type Size={sha:string;jsonBytes:number;gzipBytes:number}
export type Chunk={witness:string;locale:Locale;kind:Kind;tile:string;ids:string[];asset:Size}
export type Version={venue:string;version:string;tile:string;parts:Record<string,string>}
type BuildOptions={versions:Version[];previous?:Chunk[];resumed?:Chunk[];
  packedDetails?:boolean;
  read:(kind:Kind,locale:Locale,versions:Version[])=>Promise<[string,unknown][]>;
  store:(asset:Size,data:Uint8Array)=>Promise<void>|void;
  checkpoint?:(chunk:Chunk)=>Promise<void>|void}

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

export async function buildRegionalFragments({versions,previous=[],resumed=[],read,store,checkpoint,packedDetails=false}:BuildOptions) {
  const tiles=new Map<string,Version[]>()
  const known=new Map([...previous,...resumed].map(part=>[part.witness,part.asset]))
  const groups=new Map<string,Chunk[]>()
  for(const part of previous) {
    const key=[part.tile,part.locale,part.kind].join('/')
    const list=groups.get(key)??[]
    list.push(part)
    groups.set(key,list)
  }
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
    const packedDetail=kind==='detail'&&packedDetails
    const witness=digest(JSON.stringify([packedDetail?detailFragmentFormat:fragmentFormat,kind,locale,tile,source]))
    let asset=known.get(witness)
    const reused=Boolean(asset)
    if(!asset) {
      const raw=await read(kind,locale,rows)
      if(raw.length!==rows.length || raw.some(([id],at)=>id!==ids[at])) throw Error('fragment_source_mismatch')
      const records=raw.map(([id,item]):[string,unknown]=>{
        const value=kind==='detail'?prepareRegionalOutingDetail(item as RestaurantSource):item as NationalIndexRow['body']
        assertShareable(value)
        return [id,value]
      })
      const payload=packedDetail?detailFragmentFormat+'\n'+records.map(([id,item])=>id+'\t'+JSON.stringify(item)+'\n').join('')
        :JSON.stringify({format:fragmentFormat,kind,rows:records})
      const jsonBytes=Buffer.byteLength(payload)
      const packed=jsonBytes<=6*1_048_576?gzipSync(payload):null
      if(!packed||packed.byteLength>2*1_048_576) {
        if(rows.length===1) throw Error('venue_fragment_too_large')
        const middle=Math.ceil(rows.length/2)
        await prepare(kind,locale,tile,rows.slice(0,middle))
        await prepare(kind,locale,tile,rows.slice(middle))
        return
      }
      asset={sha:digest(packed),jsonBytes,gzipBytes:packed.byteLength}
      await store(asset,packed)
      known.set(witness,asset)
      counts.built++
    } else counts.reused++
    counts.compressedBytes+=asset.gzipBytes
    counts.expandedBytes+=asset.jsonBytes
    const chunk={witness,locale,kind,tile,ids,asset}
    if(!reused&&checkpoint) await checkpoint(chunk)
    chunks.push(chunk)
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
      const remaining=new Map(rows.map(row=>[row.venue,row]))
      for(const previousGroup of groups.get([tile,locale,kind].join('/'))??[]) {
        const members:Version[]=[]
        for(const id of previousGroup.ids){
          const row=remaining.get(id)
          if(row) members.push(row)
          remaining.delete(id)
        }
        if(members.length) await prepare(kind,locale,tile,members)
      }
      const appended=[...remaining.values()]
      for(let i=0;i<appended.length;i+=size) await prepare(kind,locale,tile,appended.slice(i,i+size))
    }
  }
  if(entries.size!==versions.length*locales.length||[...entries.values()].some(entry=>kinds.some(k=>!entry[k]))) {
    throw Error('incomplete_bilingual_manifest')
  }
  return {chunks,entries:[...entries.values()],counts}
}
