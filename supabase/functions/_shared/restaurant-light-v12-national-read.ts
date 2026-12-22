import { outingLexicalProbe, outingMenuRevocationKey, outingSearchIndexVersion, prepareIndexedOutingE,
  type OutingHydratedVenue, type OutingLexicalContext, type OutingSearchIndexE, type PreparedOutingMenus, type readSearch, type RestaurantSource }
  from './restaurant-light-v12.ts'
import { nationalOutingCompatibility, outingSearchBoxes } from './restaurant-light-v12-national.ts'
import { withoutRevokedDishes, type OutingPublicationRequest, type PreparedOutingPublication } from './restaurant-light-v12-fast-read.ts'
import type { CatalogueRead } from './restaurant-light-v12-catalogue.ts'
import { culinaryWords } from './restaurant-light-v12-v14-menu.ts'

export type NationalGuard = {denied:boolean; masked:string[]}
export type NationalIndexRow = {venue:string; guard:NationalGuard; body:{venue:RestaurantSource; rank:OutingSearchIndexE['ranking'][string];
  menus?:PreparedOutingMenus;discoveryGroups?:string[]}}
export type NationalIndexHead = {publication:string;revision:number;compatibility:string;items:NationalIndexRow[];lexicon:OutingLexicalContext;sql_ms:number}
export type NationalIndexParameters = {p_language:string;p_pin?:string|null;p_started_at:string|null;
  p_boxes:number[][];p_zone:string;p_seen:string[];p_words:string[];p_texts:string[];p_discovery:boolean}
export type NationalIndexReader = (params:NationalIndexParameters,
  read:(params:NationalIndexParameters)=>Promise<NationalIndexHead|null>)=>Promise<NationalIndexHead|null>
type Details = {items:OutingHydratedVenue[];sql_ms:number}
type DetailParameters = {p_pin:string;p_language:string;p_ids:string[];p_guards:Record<string,NationalGuard>}
export type NationalDetailsReader = (params:DetailParameters,read:(params:DetailParameters)=>Promise<Details|null>)=>Promise<Details|null>
type AvailabilityParameters = Omit<DetailParameters,'p_language'>
export type NationalAvailabilityCheck = (params:AvailabilityParameters)=>Promise<{valid:boolean;sql_ms:number}>
type ReadPhase = 'response_body'|'utf8_decode'|'json_parse'|'selection'
export type NationalReadTrace = (phase:ReadPhase,ms:number)=>void

export async function readNationalOutingE(url:string,key:string,search:ReturnType<typeof readSearch>,visitClock:()=>Date,
  request:OutingPublicationRequest,record?:(read:CatalogueRead)=>void,http=fetch,
  trace?:NationalReadTrace,readIndex?:NationalIndexReader,readDetails?:NationalDetailsReader,
  checkAvailability?:NationalAvailabilityCheck):Promise<PreparedOutingPublication> {
  const timing = {sql_ms:0,transfer_ms:0,rpc_ms:0,bytes:0}
  const headers={apikey:key,authorization:'Bearer '+key,'content-type':'application/json'}
  async function rpc<T>(name:string,body:Record<string,unknown>,measure=true) {
    const started=performance.now()
    const response=await http(new URL('/rest/v1/rpc/helpeat_outing_national_'+name,url),{
      method:'POST',redirect:'error',headers,body:JSON.stringify(body),
    })
    if(!response.ok) throw Error('UNAVAILABLE')
    const received=performance.now()
    const data=await response.arrayBuffer()
    const loaded=performance.now()
    if(measure) {
      timing.transfer_ms+=loaded-received
      timing.rpc_ms+=loaded-started
      timing.bytes+=data.byteLength
    }
    const decoded=new TextDecoder().decode(data)
    const decodedAt=trace?performance.now():0
    const parsed=JSON.parse(decoded) as T
    if(trace) {
      const parsedAt=performance.now()
      trace('response_body',loaded-received)
      trace('utf8_decode',decodedAt-loaded)
      trace('json_parse',parsedAt-decodedAt)
    }
    return parsed
  }
  const lexical=outingLexicalProbe(search.wish)
  const params:NationalIndexParameters={p_language:search.locale,p_pin:request.pin,p_started_at:request.received.toISOString(),
    p_boxes:search.origin?outingSearchBoxes(search.origin):[],p_zone:search.origin?'':culinaryWords(search.zone),
    p_seen:search.seen,p_words:lexical.tokens,p_texts:lexical.texts,p_discovery:search.wish.length===0}
  const loadHead=(parameters:NationalIndexParameters)=>rpc<NationalIndexHead|null>('index',parameters)
  const head=await (readIndex?readIndex(params,loadHead):loadHead(params))
  if(!head) throw Error(request.pin?'outingRefreshResults':'UNAVAILABLE')
  if(head.compatibility!==nationalOutingCompatibility || request.pin && request.pin!==head.publication
    || !Array.isArray(head.items) || !Array.isArray(head.lexicon?.terms) || !Array.isArray(head.lexicon.dishTerms)
    || !Array.isArray(head.lexicon.categoryLabels) || !Array.isArray(head.lexicon.zones)
    || !Number.isFinite(head.sql_ms)) throw Error('UNAVAILABLE')
  timing.sql_ms=head.sql_ms
  const indexBytes=timing.bytes
  const planned=performance.now()
  const guards:Record<string,NationalGuard>=Object.create(null)
  const menus:Record<string,PreparedOutingMenus>=Object.create(null)
  const discoveryGroups:Record<string,string[]>=Object.create(null)
  const allow=(id:string)=>(label:string)=>!guards[id].masked.includes(outingMenuRevocationKey(label))
  const index:OutingSearchIndexE={version:outingSearchIndexVersion,catalogue:{restaurants:[],dishTerms:[]},ranking:Object.create(null)}
  for(const {venue,body,guard} of head.items) {
    if(guard.denied || !Array.isArray(guard.masked) || body.venue.id!==venue || Object.hasOwn(guards,venue)) throw Error('UNAVAILABLE')
    guards[venue]=guard
    if(guard.masked.length) {
      index.ranking[venue]={...body.rank,facts:{...body.rank.facts,specialties:body.rank.facts.specialties.filter(allow(venue))}}
      index.catalogue.restaurants.push(withoutRevokedDishes(body.venue,allow(venue)))
    } else {
      index.ranking[venue]=body.rank
      index.catalogue.restaurants.push(body.venue)
      if(body.menus) menus[venue]=body.menus
      else if(Array.isArray(body.discoveryGroups)) discoveryGroups[venue]=body.discoveryGroups
    }
  }
  const pinned={p_pin:head.publication,p_language:search.locale}
  const shortlistGuards:Record<string,NationalGuard>=Object.create(null)
  let ids:string[] = [], hydrationMs=0
  trace?.('selection',performance.now()-planned)
  const prepared=await prepareIndexedOutingE(index,search,visitClock(),async selected=>{
    ids=selected
    for(const id of ids) shortlistGuards[id]=guards[id]
    const started=performance.now()
    const parameters={...pinned,p_ids:ids,p_guards:shortlistGuards}
    const load=(value:DetailParameters)=>rpc<Details|null>('details',value)
    const detail=await (readDetails?readDetails(parameters,load):load(parameters))
    if(!detail) throw Error('outingRefreshResults')
    if(!Number.isFinite(detail.sql_ms)||!Array.isArray(detail.items)) throw Error('UNAVAILABLE')
    timing.sql_ms+=detail.sql_ms
    hydrationMs=performance.now()-started
    return detail.items.map(venue=>{
      if(!guards[venue.id]?.masked.length) return venue
      if('display' in venue) throw Error('outingRefreshResults')
      return withoutRevokedDishes(venue,allow(venue.id))
    })
  },{lexicon:head.lexicon,menus,discoveryGroups},trace?ms=>trace('selection',ms):undefined)
  const selectionMs=Math.max(0,performance.now()-planned-hydrationMs)
  let availabilityMs=0
  const report=()=>record?.({...timing,source:'projected',revision:head.revision,publication:head.publication,fast_publication_hit:true,
    fast_index_bytes:indexBytes,fast_details_bytes:timing.bytes-indexBytes,fast_hydration_ms:hydrationMs,
    fast_availability_ms:availabilityMs,selection_ms:selectionMs})
  report()
  return {prepared,publication:head.publication,availabilityStamp:JSON.stringify(shortlistGuards),async verify(){
    const started=performance.now()
    const parameters={p_pin:head.publication,p_ids:ids,p_guards:shortlistGuards}
    const availability=checkAvailability ? await checkAvailability(parameters)
      : {valid:await rpc<boolean>('check',parameters,false),sql_ms:0}
    availabilityMs=performance.now()-started
    timing.sql_ms+=availability.sql_ms
    report()
    if(availability.valid!==true) throw Error('outingRefreshResults')
  }}
}
