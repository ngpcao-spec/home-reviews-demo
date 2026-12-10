import type { Catalogue } from './restaurant-light-v12.ts'

export type CatalogueRead = {
  source: 'projected' | 'overlay' | 'direct'
  revision: number | null
  sql_ms: number
  transfer_ms: number
  rpc_ms: number
  bytes: number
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
