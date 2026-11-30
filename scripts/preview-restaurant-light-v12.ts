import { restaurantV12Handler } from '../supabase/functions/_shared/restaurant-light-v12-api.ts'
import type { Catalogue } from '../supabase/functions/_shared/restaurant-light-v12.ts'

const path = Deno.args[0]
if (!path) throw Error('Pass a local, read-only catalogue snapshot.')
const catalogue:Catalogue = JSON.parse(await Deno.readTextFile(path))
if (!Array.isArray(catalogue.restaurants) || !Array.isArray(catalogue.dishTerms)) throw Error('Invalid snapshot')

const handler = restaurantV12Handler({
  origin:'http://127.0.0.1:4173',
  authorize:async (_request,audience) => {
    if (audience.kind!=='helpeat') throw Error('FORBIDDEN')
    return {user:'local-preview',scope:'preview',organization:null}
  },
  catalogue:async()=>catalogue,
})
Deno.serve({hostname:'127.0.0.1',port:4317},async request=>new URL(request.url).pathname==='/helpeat/api/outing-v12'
  ? handler(request) : new Response(null,{status:404}))
