import { buildOutingMenuIndex, buildOutingRankFacts,buildOutingSlimVenue, outingCategoryProbes, outingDailyCheckout,
  outingDictionaryTerms, outingRegionValues, packedOutingMenus, type Catalogue, type RestaurantSource } from './restaurant-light-v12.ts'
import { projectLightV12D, type CulinaryProjectionD, type MenuPublicationD } from './restaurant-light-v12-d.ts'
import { documentedDishLabels } from './restaurant-light-v12-daily-build.ts'
import { culinaryWords } from './restaurant-light-v12-v14-menu.ts'
import { cuisineGroups } from './restaurant-light-v12-v14-refined.ts'
import type { Point } from './restaurant-recommendation-engine-v1.ts'

export const nationalOutingCompatibility = outingDailyCheckout+':regional-1'
export type NationalSource = {
  venue:RestaurantSource
  organization:string
  scope:string
  dishes:string[]
  reportsFr:NonNullable<RestaurantSource['reportSheets']>
  evidence:MenuPublicationD[]
}

// Keep all potentially eligible points. E still applies its exact rounded
// 20 km distance and its 5/10/20 km expansion on the returned rows.
export function outingSearchBoxes({latitude,longitude}:Point) {
  const radians=Math.PI/180
  const angle=20_001/6_371_008.8
  const margin=angle/radians
  const south=Math.max(-90,latitude-margin),north=Math.min(90,latitude+margin)
  const width=south===-90 || north===90 ? 180 : Math.asin(Math.sin(angle)/Math.cos(latitude*radians))/radians+1e-9
  const west=longitude-width,east=longitude+width
  return width===180 ? [[-180,south,180,north]]
    : west < -180 ? [[west+360,south,180,north],[-180,south,east,north]]
    : east > 180 ? [[west,south,180,north],[-180,south,east-360,north]]
    : [[west,south,east,north]]
}

export function outingRegionPhrases(venue:RestaurantSource) {
  const keys = new Set<string>()
  for (const value of outingRegionValues(venue)) {
    const words = culinaryWords(value).split(' ').filter(Boolean)
    for (let i=0;i<words.length;i++) {
      let key=''
      for (let j=i;j<words.length;j++) {
        key+=(j===i?'':' ')+words[j]
        keys.add(key)
      }
    }
  }
  return [...keys].sort()
}

type Term = {key:string;label:string}
type Posting = {language:'vi'|'fr'|'*';kind:0|1|2|3;ordinal:number;plain:string;alternate:string;len:number;key:string;label:string}
function postings(terms:Term[],language:Posting['language'],kind:Posting['kind']):Posting[] {
  return terms.map(({key,label},ordinal)=>({language,kind,ordinal,plain:culinaryWords(label),
    alternate:'',len:label.length,key,label}))
}
export const nationalDictionary = (terms:Catalogue['dishTerms'])=>postings(outingDictionaryTerms(terms),'*',0)

export const outingCulinaryMaterial = ({venue,evidence}:NationalSource) => {
  const {id,name,type,cuisines,categoryLabels,usages,specialties,dishSpecialty,menu,menuCleanupPilot}=venue
  return {id,name,type,cuisines,categoryLabels,usages,specialties,dishSpecialty,menu,menuCleanupPilot,evidence}
}

function withObservedReports(venue:RestaurantSource, reports?:RestaurantSource['reportSheets']):RestaurantSource {
  return reports===undefined?venue:{...venue,reportSheets:reports}
}

export type PreparedNationalCulinary = {
  projection:CulinaryProjectionD
  vi:ReturnType<typeof buildOutingMenuIndex>
  fr:ReturnType<typeof buildOutingMenuIndex>
}
type Rank = ReturnType<typeof buildOutingRankFacts>
function rankMaterial(r:RestaurantSource) {
  const {id,reportSheets,sheet,score,features,type,cuisines,categoryLabels,usages,specialties,dishSpecialty,capacity,homeScore,homeReviewCount}=r
  return {id,reportSheets,sheet,score,features,type,cuisines,categoryLabels,usages,specialties,dishSpecialty,capacity,homeScore,homeReviewCount}
}
export function prepareNationalVenue(source:NationalSource, existing?:PreparedNationalCulinary,ranks?:[Rank|undefined,Rank|undefined]) {
  const projection = existing?.projection ?? projectLightV12D({restaurants:[source.venue],dishTerms:[]},source.evidence).restaurants[0].culinaryD
  const {reportSheets,sheet,score,photo,homeScore,homeReviewCount,menu,menuCleanupPilot,culinaryD,...core}=source.venue
  const venue={...source.venue,culinaryD:projection}
  const menuVi=existing?.vi??buildOutingMenuIndex(venue,'vi')
  const menuFr=existing?.fr??buildOutingMenuIndex(venue,'fr')
  const {regular,culinary,raw,regularTerms,culinaryTerms,categoryLabels}=menuVi
  const location=source.venue.point
  const slim=(locale:'vi'|'fr')=>{
    const {menu,menuCleanupPilot,...rest}=buildOutingSlimVenue(venue,locale)
    return rest
  }
  const indexVi={venue:slim('vi'),rank:ranks?.[0]??buildOutingRankFacts(venue),menus:packedOutingMenus(regular,culinary)}
  const indexFr={venue:slim('fr'),rank:ranks?.[1]??buildOutingRankFacts(withObservedReports(venue,source.reportsFr)),
    menus:packedOutingMenus(menuFr.regular,menuFr.culinary)}
  const discovery=(index:typeof indexVi)=>{
    const {culinaryD,...entry}=index.venue
    return {venue:entry,rank:index.rank,discoveryGroups:cuisineGroups(entry.cuisines??[],index.rank.facts.specialties,
      index.menus.regular.published,true)}
  }
  return {
    venue:source.venue.id,organization:source.organization,place_id:source.venue.placeId??null,scope:source.scope,
    dishes:[...new Set(source.dishes)].sort(), labels:documentedDishLabels(venue),
    longitude:location?.longitude??null,latitude:location?.latitude??null,
    regions:outingRegionPhrases(source.venue), zones:source.venue.zones?.slice(0,3).filter((x):x is string=>Boolean(x))??[],
    parts:{
      core, menu:{menu,menuCleanupPilot}, images:{photo}, rating:{homeScore,homeReviewCount},
      reportsVi:{reportSheets,sheet,score},reportsFr:{reportSheets:source.reportsFr},
      proof:{projection,vi:menuVi,fr:menuFr},
      indexVi,indexFr,discoveryVi:discovery(indexVi),discoveryFr:discovery(indexFr),
    },
    terms:[
      ...postings(raw,'*',1),...postings(regularTerms,'vi',2),...postings(culinaryTerms,'vi',3),
      ...postings(menuFr.regularTerms,'fr',2),...postings(menuFr.culinaryTerms,'fr',3),
      ...categoryLabels.map((label,ordinal)=>{
        const [plain='',alternate='']=outingCategoryProbes(label)
        return {language:'*',kind:4,ordinal,plain,alternate,len:label.length,key:'',label}
      }),
    ],
  }
}

type Work={venue:string;lease:string;input:NationalSource;attempts:number}
type Rpc=<T>(name:string,parameters:Record<string,unknown>)=>Promise<T>
export async function prepareNationalOutingBatch(rpc:Rpc,release:string,{limit=8,bytes=1_400_000}={}) {
  const started=performance.now()
  const work=await rpc<Work[]>('claim',{p_release:release,p_limit:limit,p_bytes:bytes})
  if(!work.length) return {completed:0,claimed:0,reusedProofs:0,reusedRankings:0,retries:0,compile_ms:0,ms:performance.now()-started}
  const encode = new TextEncoder()
  const hash=async (type:string,value:unknown)=>{
    const encoded=encode.encode(JSON.stringify([nationalOutingCompatibility,type,value]))
    const digest=await crypto.subtle.digest('SHA-256',encoded)
    return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('')
  }
  const refs=await Promise.all(work.map(job=>Promise.all([
    hash('culinary',outingCulinaryMaterial(job.input)),
    hash('ranking',rankMaterial(job.input.venue)),
    hash('ranking',rankMaterial(withObservedReports(job.input.venue,job.input.reportsFr))),
  ])))
  const previous=await rpc<Record<string,PreparedNationalCulinary|Rank>>('proofs',{p_keys:[...new Set(refs.flat())]})
  const compileStarted=performance.now()
  const results=work.map((job,index)=>{
    const [proof_key,rank_vi_key,rank_fr_key]=refs[index]
    return {venue:job.venue,lease:job.lease,proof_key,rank_vi_key,rank_fr_key,
      output:prepareNationalVenue(job.input,previous[proof_key] as PreparedNationalCulinary|undefined,
        [previous[rank_vi_key] as Rank|undefined,previous[rank_fr_key] as Rank|undefined])}
  })
  const compileMs=performance.now()-compileStarted
  const completed=await rpc<number>('finish',{p_release:release,p_results:results})
  return {completed,claimed:work.length,reusedProofs:refs.filter(([proof])=>Object.hasOwn(previous,proof)).length,
    reusedRankings:refs.reduce((n,[,vi,fr])=>n+Number(Object.hasOwn(previous,vi))+Number(Object.hasOwn(previous,fr)),0),
    retries:work.filter(job=>job.attempts>1).length,compile_ms:compileMs,ms:performance.now()-started}
}
