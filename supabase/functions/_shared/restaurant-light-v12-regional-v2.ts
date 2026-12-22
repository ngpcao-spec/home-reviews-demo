import {Buffer} from 'node:buffer'
import type {NationalDetailsReader,NationalGuard,NationalIndexHead,NationalIndexReader,NationalIndexRow} from './restaurant-light-v12-national-read.ts'
import type {PreparedOutingDetail} from './restaurant-light-v12.ts'

const maxJsonBytes=6*1_048_576
const maxGzipBytes=2*1_048_576
const sha256=/^[0-9a-f]{64}$/
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const decoder=new TextDecoder('utf-8',{fatal:true})
export const fragmentFormat='helpeat-regional-fragment-v2'
export const regionalTestBucket='helpeat-test-regional-v2'
export const detailFragmentFormat='helpeat-regional-detail-lines-v1'
const detailHeader=new TextEncoder().encode(detailFragmentFormat+'\n')

type Ref=[sha:string,jsonBytes:number,gzipBytes:number]
type Fragment={format:typeof fragmentFormat;kind:'index'|'discovery'|'detail';rows:[string,unknown][]}
type Entries={kind:Fragment['kind'];read:(id:string,trace:Trace)=>unknown}
type Route=[venue:string,indexRef:number,detailRef:number,masked:string[]|null]
type Metadata=Omit<NationalIndexHead,'items'>&{items:Route[];refs:Ref[]}
type Trace=(bucket:string,ms:number)=>void
type Rpc=<T>(rpc:string,request:Record<string,unknown>)=>Promise<T>
type Download=(ref:Ref)=>Promise<Uint8Array>

async function gunzip(data:Uint8Array,maximum:number,trace:Trace) {
  const allocating=performance.now()
  const out=new Uint8Array(maximum)
  trace('buffer_allocate_ms',performance.now()-allocating)
  trace('buffer_allocate_bytes',maximum)
  const source=new ReadableStream<BufferSource>({start(controller){
    controller.enqueue(data as Uint8Array<ArrayBuffer>)
    controller.close()
  }})
  const reader=source.pipeThrough(new DecompressionStream('gzip')).getReader()
  let used=0
  try {
    for(;;) {
      const {value,done}=await reader.read()
      if(done) break
      if(used+value.byteLength>maximum) throw Error('invalid_fragment_length')
      out.set(value,used)
      used+=value.byteLength
    }
    if(used!==maximum) throw Error('invalid_fragment_length')
    return out
  } finally {await reader.cancel().catch(()=>{})}
}

function checkedRef(value:Ref) {
  if(!Array.isArray(value)||value.length!==3||!sha256.test(value[0])||!Number.isInteger(value[1])
    ||value[1]<1||value[1]>maxJsonBytes||!Number.isInteger(value[2])||value[2]<1||value[2]>maxGzipBytes) {
    throw Error('invalid_fragment_reference')
  }
  return value
}

export async function fragmentDigest(bytes:Uint8Array) {
  const value=await crypto.subtle.digest('SHA-256',bytes as Uint8Array<ArrayBuffer>)
  return Array.from(new Uint8Array(value),x=>x.toString(16).padStart(2,'0')).join('')
}

async function unpack(ref:Ref,bytes:Uint8Array,trace:Trace) {
  const verifiedAt=performance.now()
  if(bytes.byteLength!==ref[2] || await fragmentDigest(bytes)!==ref[0]) throw Error('invalid_fragment_digest')
  trace('fragment_integrity',performance.now()-verifiedAt)
  const started=performance.now()
  const raw=await gunzip(bytes,ref[1],trace)
  trace('decompress',performance.now()-started)
  if(detailHeader.every((byte,i)=>raw[i]===byte)) return indexedDetail(raw,trace)
  const decodeAt=performance.now()
  const decoded=decoder.decode(raw)
  trace('utf8_decode',performance.now()-decodeAt)
  const parseAt=performance.now()
  const document:Fragment=JSON.parse(decoded)
  trace('fragment_parse',performance.now()-parseAt)
  if(document.format!==fragmentFormat || !['index','discovery','detail'].includes(document.kind) || !Array.isArray(document.rows)) {
    throw Error('invalid_fragment')
  }
  const mapping=performance.now()
  const rows=new Map<string,unknown>()
  for(const [id,value] of document.rows){
    if(!uuid.test(id)||rows.has(id)) throw Error('invalid_fragment_rows')
    rows.set(id,value)
  }
  trace('fragment_map',performance.now()-mapping)
  return {kind:document.kind,read:(id:string)=>rows.get(id)}
}

function indexedDetail(bytes:Uint8Array,trace:Trace):Entries {
  const started=performance.now()
  const body=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const positions=new Map<string,number>()
  // A selected row replaces its offset with a parsed value. The original
  // buffer remains shared without a second full-document allocation.
  const parsed=new Map<string,unknown>()
  for(let offset=detailHeader.length;offset<body.length;){
    const next=body.indexOf(10,offset)
    const split=offset+36
    if(next<=split+1||body[split]!==9) throw Error('invalid_detail_record')
    const id=body.toString('ascii',offset,split)
    if(!uuid.test(id)||positions.has(id)) throw Error('invalid_detail_record')
    positions.set(id,split+1)
    offset=next+1
  }
  trace('detail_offsets',performance.now()-started)
  return {kind:'detail',read(id,observer){
    if(parsed.has(id)) {observer('detail_row_hits',1);return parsed.get(id)}
    const at=positions.get(id)
    if(at===undefined) return
    const since=performance.now()
    const end=body.indexOf(10,at)
    const value=JSON.parse(decoder.decode(body.subarray(at,end)))
    parsed.set(id,value)
    positions.delete(id)
    observer('detail_rows_parsed',1)
    observer('detail_row_parse_ms',performance.now()-since)
    return value
  }}
}

export class RegionalFragmentCache {
  private readonly values=new Map<string,{value:Entries;weight:number}>()
  private readonly pending=new Map<string,Promise<Entries>>()
  private readonly queue:{weight:number;admit:()=>void}[]=[]
  private active=0
  private activeWeight=0
  private weight=0
  private readonly budget:number
  private readonly capacity:number

  // Weight accounts for the parsed objects as well as their UTF-8 equivalent.
  // The Edge heap is measured separately, since the estimate is deliberately bounded.
  constructor(budget=40*1_048_576,capacity=72) {
    this.budget=budget
    this.capacity=capacity
  }

  get cachedWeight(){return this.weight}
  get inFlightWeight(){return this.activeWeight}
  get cachedCount(){return this.values.size}

  private admitQueued() {
    while(this.active<4) {
      const next=this.queue[0]
      if(!next||this.activeWeight+next.weight>16*1_048_576) return
      this.queue.shift()
      this.active++
      this.activeWeight+=next.weight
      next.admit()
    }
  }

  private async limited(ref:Ref,task:(queuedMs:number)=>Promise<Entries>) {
    // Include the compressed input and scratch space as well as the plain
    // buffer. Bound concurrent allocations for both cache modes.
    const weight=ref[1]*2+ref[2]
    if(this.queue.length>=256) throw Error('fragment_queue_full')
    const queuedAt=performance.now()
    await new Promise<void>(admit=>{
      this.queue.push({weight,admit})
      this.admitQueued()
    })
    const wait=performance.now()-queuedAt
    try {return await task(wait)}
    finally {
      this.active--
      this.activeWeight-=weight
      this.admitQueued()
    }
  }

  async get(refs:Ref[],load:(missing:Ref[])=>Promise<Uint8Array[]>,cache:boolean,trace:Trace,download?:Download) {
    const wanted=[...new Map(refs.map(ref=>[ref[0],ref])).values()]
    const wantedValues=new Map<string,Entries|Promise<Entries>>()
    const missing:Ref[]=[]
    let hits=0,joins=0
    for(const ref of wanted) {
      const [sha]=ref
      const entry=cache?this.values.get(sha):undefined
      if(entry) {
        this.values.delete(sha)
        this.values.set(sha,entry)
        wantedValues.set(sha,entry.value)
        hits++
        continue
      }
      const inflight=cache?this.pending.get(sha):undefined
      if(inflight) {
        wantedValues.set(sha,inflight)
        joins++
      } else missing.push(ref)
    }
    if(missing.length) {
      const incoming=download?null:load(missing)
      for(const [i,ref] of missing.entries()) {
        const [sha]=ref
        const value=this.limited(ref,async(wait)=>{
          trace('fragment_queue_wait',wait)
          const at=performance.now()
          const bytes=download?await download(ref):(await incoming!)[i]
          if(download) trace('storage_fragment_wait',performance.now()-at)
          return unpack(ref,bytes,trace)
        }).then((entry)=>{
          if(cache) this.put(ref,entry)
          return entry
        }).finally(()=>{
          if(this.pending.get(sha)===value) this.pending.delete(sha)
        })
        if(cache) this.pending.set(sha,value)
        wantedValues.set(sha,value)
      }
    }
    const documents=new Map(await Promise.all([...wantedValues].map(async ([sha,value])=>[sha,await value] as const)))
    return {documents,hits,joins,misses:missing.length}
  }

  private put(ref:Ref,value:Entries) {
    const [sha,raw]=ref
    const weight=raw*3
    if(weight>this.budget||this.values.has(sha)) return
    while(this.weight+weight>this.budget || this.values.size>=this.capacity) {
      const oldest=this.values.entries().next().value
      if(!oldest) return
      this.values.delete(oldest[0])
      this.weight-=oldest[1].weight
    }
    this.values.set(sha,{value,weight})
    this.weight+=weight
  }
}

function assetObject(ref:Ref,documents:Map<string,Entries>,id:string,kind:Fragment['kind'],trace:Trace) {
  const document=documents.get(ref[0])
  const row=document?.read(id,trace)
  if(!document||document.kind!==kind||!row||typeof row!=='object') throw Error('fragment_missing_venue')
  return row
}

type Options={metaName:string;contactsName:string;rpc:Rpc;cache:RegionalFragmentCache;useCache:boolean;trace:Trace;
  counts:(n:{hits:number;joins:number;misses:number})=>void;download?:Download}

export function regionalV2Reader(options:Options):{readIndex:NationalIndexReader;readDetails:NationalDetailsReader} {
  const {rpc,cache,useCache,trace,counts,download}=options
  let metadata:Metadata|undefined
  const permitted=new Map<string,Route>()
  async function load(missing:Ref[]) {
    const blobs:Uint8Array[]=[]
    const batchSize=download?4:16
    for(let i=0;i<missing.length;i+=batchSize) {
      const refs=missing.slice(i,i+batchSize)
      if(download) {
        blobs.push(...await Promise.all(refs.map(download)))
      } else {
        const data=await rpc<{assets:Record<string,string>;sql_ms:number}>('helpeat_regional_v2_assets',{p_keys:refs.map(r=>r[0])})
        if(!Number.isFinite(data?.sql_ms)) throw Error('postgres_fragment_unavailable')
        trace('sql_assets',data.sql_ms)
        const started=performance.now()
        for(const [sha,,size] of refs) {
          const encoded=data.assets?.[sha]
          if(typeof encoded!=='string'||encoded.length!==4*Math.ceil(size/3)) throw Error('postgres_fragment_unavailable')
          blobs.push(Buffer.from(encoded,'base64'))
        }
        trace('base64_decode',performance.now()-started)
      }
    }
    return blobs
  }
  const get=async(refs:Ref[])=>{
    const started=performance.now()
    const outcome=await cache.get(refs,load,useCache,trace,download)
    if(download && refs.length) trace('storage_read',performance.now()-started)
    counts(outcome)
    return outcome.documents
  }

  return {
    async readIndex(params) {
      const meta=await rpc<Metadata|null>(options.metaName,{...params,p_pin:params.p_pin??null})
      if(!meta) return null
      if(!Array.isArray(meta.refs) || !Array.isArray(meta.items) || !meta.refs.every(checkedRef)) throw Error('invalid_regional_manifest')
      const references=new Set<Ref>()
      for(const item of meta.items) {
        const [id,index,detail,masked]=item
        if(!uuid.test(id)||permitted.has(id)||!meta.refs[index]||!meta.refs[detail]||
          (masked!==null&&(!Array.isArray(masked)||masked.some(label=>typeof label!=='string')))) throw Error('invalid_regional_route')
        permitted.set(id,item)
        references.add(meta.refs[index])
        if(masked?.length) references.add(meta.refs[detail])
      }
      const fragments=await get([...references])
      const items=meta.items.map(([venue,index,detail,masked]):NationalIndexRow=>{
        let body=assetObject(meta.refs[index],fragments,venue,params.p_discovery&&!masked?.length?'discovery':'index',trace) as NationalIndexRow['body']
        if(masked?.length) {
          const legacy=assetObject(meta.refs[detail],fragments,venue,'detail',trace) as PreparedOutingDetail
          const {menu,menuCleanupPilot}=legacy.source
          body={...body,venue:{...body.venue,menu,menuCleanupPilot}}
        }
        return {venue,body,guard:{denied:false,masked:masked??[]}}
      })
      metadata=meta
      return {publication:meta.publication,revision:meta.revision,compatibility:meta.compatibility,lexicon:meta.lexicon,
        sql_ms:meta.sql_ms,items}
    },
    async readDetails(params,read) {
      if(!metadata || metadata.publication!==params.p_pin) throw Error('invalid_regional_pin')
      if(params.p_ids.some(id=>!permitted.has(id))) throw Error('fragment_missing_venue')
      const masks=params.p_guards as Record<string,NationalGuard>
      // Reuse the legacy masked-menu path for the rare exception, with all its
      // updated label filtering. Never reconstruct an unguarded masked card.
      if(params.p_ids.some(id=>masks[id]?.masked.length)) return read(params)
      const contacts=await rpc<{contacts:[string,string|null][];sql_ms:number}|null>(options.contactsName,
        {p_pin:params.p_pin,p_ids:params.p_ids,p_guards:params.p_guards})
      if(!contacts||!Number.isFinite(contacts.sql_ms)||!Array.isArray(contacts.contacts)) return null
      const byId=new Map(contacts.contacts)
      if(byId.size!==params.p_ids.length||params.p_ids.some(id=>!byId.has(id))) return null
      const refs=params.p_ids.map(id=>metadata!.refs[permitted.get(id)![2]])
      const details=await get(refs)
      const items=params.p_ids.map((id,i)=>{
        const item=assetObject(refs[i],details,id,'detail',trace) as PreparedOutingDetail
        if(item.id!==id||item.source?.id!==id||!item.display) throw Error('invalid_regional_detail')
        return {...item,source:{...item.source,contact:byId.get(id)??undefined}}
      })
      return {items,sql_ms:contacts.sql_ms}
    },
  }
}
