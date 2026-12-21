import type { Catalogue } from './restaurant-light-v12.ts'
import { lightV12DCache, projectLightV12D, type CulinaryProjectionD, type MenuPublicationD } from './restaurant-light-v12-d.ts'

export type CatalogueRead = {
  source: 'projected' | 'overlay' | 'direct'
  revision: number | null
  sql_ms: number
  transfer_ms: number
  rpc_ms: number
  bytes: number
  d_publication_hit?: boolean
  d_publish_ms?: number
  retry_count?: number
  fast_publication_hit?: boolean
  fast_index_bytes?: number
  fast_details_bytes?: number
  fast_refresh_ms?: number
  selection_ms?: number
}

export async function readMeasuredOutingCatalogue(url: string, serviceKey: string, locale: string,
  record?: (read: CatalogueRead)=>void, http = fetch) {
  const started = performance.now()
  const response = await http(new URL('/rest/v1/rpc/helpeat_outing_catalog_timed',url),{
    method:'POST',redirect:'error',
    headers:{apikey:serviceKey,authorization:'Bearer '+serviceKey,'content-type':'application/json',
      accept:'application/vnd.pgrst.object+json'},
    body:JSON.stringify({p_language:locale}),
  })
  if (!response.ok) throw Error('UNAVAILABLE')
  const bodyStarted = performance.now()
  const body = await response.arrayBuffer()
  const bodyFinished = performance.now()
  const data = JSON.parse(new TextDecoder().decode(body)) as { catalogue:Catalogue } & Pick<CatalogueRead,'source'|'revision'|'sql_ms'>
  if (!data.catalogue || !['projected','overlay','direct'].includes(data.source)
    || !Number.isFinite(data.sql_ms) || data.sql_ms < 0) throw Error('UNAVAILABLE')
  record?.({source:data.source,revision:data.revision,sql_ms:data.sql_ms,bytes:body.byteLength,
    transfer_ms:bodyFinished-bodyStarted,rpc_ms:bodyFinished-started})
  return data.catalogue
}

export async function readPublishedOutingD(url:string,serviceKey:string,locale:string,
  record?:(read:CatalogueRead)=>void,http=fetch,options:{retryTimeout?:boolean; lease?:string}={}) {
  const headers = {apikey:serviceKey,authorization:'Bearer '+serviceKey,'content-type':'application/json'}
  const started=performance.now()
  const read=()=>http(new URL('/rest/v1/rpc/helpeat_outing_d_catalog',url),{
    method:'POST',redirect:'error',headers:{...headers,accept:'application/vnd.pgrst.object+json'},
    body:JSON.stringify({p_language:locale,p_algorithm:lightV12DCache,...(options.lease ? {p_lease:options.lease} : {})}),
  })
  let response=await read()
  let retried=false
  if (!response.ok && options.retryTimeout!==false) {
    const error=await response.json().catch(()=>null)
    if (error?.code !== '57014' || typeof error.message !== 'string'
      || !error.message.includes('statement timeout')) throw Error('UNAVAILABLE')
    // Retry the catalogue read only. It happens before reserving or calling the provider.
    await new Promise(resolve=>setTimeout(resolve,250+Math.random()*250))
    retried=true
    response=await read()
  }
  if (!response.ok) throw Error('UNAVAILABLE')
  const bodyStarted=performance.now()
  const body=await response.arrayBuffer()
  const bodyFinished=performance.now()
  const data=JSON.parse(new TextDecoder().decode(body)) as {
    catalogue:Catalogue; basis:string; observed_at:string; culinary:Record<string,CulinaryProjectionD>|null;
    evidence:MenuPublicationD[]|null
  } & Pick<CatalogueRead,'source'|'revision'|'sql_ms'>
  if (!Array.isArray(data.catalogue?.restaurants) || !Array.isArray(data.catalogue.dishTerms)
    || !['projected','overlay','direct'].includes(data.source) || !Number.isFinite(data.sql_ms) || data.sql_ms<0
    || !/^[a-f0-9]{32}$/.test(data.basis) || !Number.isFinite(Date.parse(data.observed_at))) throw Error('UNAVAILABLE')

  const publicationStarted=performance.now()
  const hit=data.culinary!==null
  let catalogue:Catalogue
  if (hit) {
    const culinary=data.culinary
    if (!culinary || Object.keys(culinary).length!==data.catalogue.restaurants.length) throw Error('UNAVAILABLE')
    const restaurants=data.catalogue.restaurants.map(venue=>{
      const proof=Object.hasOwn(culinary,venue.id) ? culinary[venue.id] : null
      if (!proof?.specialties || !Array.isArray(proof.menu?.vi) || !Array.isArray(proof.menu?.fr)) throw Error('UNAVAILABLE')
      return {...venue,culinaryD:proof}
    })
    catalogue={...data.catalogue,restaurants}
  } else {
    if (!Array.isArray(data.evidence)) throw Error('UNAVAILABLE')
    catalogue=projectLightV12D(data.catalogue,data.evidence)
    const culinary=Object.fromEntries(catalogue.restaurants.map(venue=>[venue.id,venue.culinaryD]))
    const published=await http(new URL('/rest/v1/rpc/helpeat_outing_d_publish',url),{
      method:'POST',redirect:'error',headers,body:JSON.stringify({p_language:locale,p_basis:data.basis,
        p_observed_at:data.observed_at,p_culinary:culinary}),
    })
    if (!published.ok || await published.json()!==true) throw Error('UNAVAILABLE')
  }
  record?.({source:data.source,revision:data.revision,sql_ms:data.sql_ms,bytes:body.byteLength,
    transfer_ms:bodyFinished-bodyStarted,rpc_ms:bodyFinished-started,d_publication_hit:hit,
    d_publish_ms:hit?0:performance.now()-publicationStarted,...(retried ? {retry_count:1} : {})})
  return catalogue
}
