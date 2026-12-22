import { assertMembership, requireUser } from './auth.ts'
import { restaurantV12Handler } from './restaurant-light-v12-api.ts'
import type { Catalogue } from './restaurant-light-v12.ts'
import { readMeasuredOutingCatalogue, readPublishedOutingD } from './restaurant-light-v12-catalogue.ts'
import { readNationalOutingE } from './restaurant-light-v12-national-read.ts'
import { readStoredNationalOutingE } from './restaurant-light-v12-storage-read.ts'
import { createClient } from 'npm:@supabase/supabase-js@2.117.2'

const pilotIds = new Set((Deno.env.get('RESTAURANT_LIGHT_V12_PILOTS') ?? '').split(',').map(id=>id.trim()).filter(Boolean))
const adminClient = createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}})

export function createRestaurantLightV12Edge({
  test = false, useCommonPilotCatalogue = false, publicHelpeat = false, publicSpecialtyD = false, publicCriteriaE = false,
  storagePilot = false, publicStorage = false,
} = {}) {
  const v14 = test && (useCommonPilotCatalogue || Deno.env.get('RESTAURANT_LIGHT_V12_TEST_CATALOGUE_V14') === 'true')
  const projection = v14 && Deno.env.get('RESTAURANT_LIGHT_V12_TEST_PROJECTION') === 'true'
  const commonCatalogue = publicHelpeat || v14 && (useCommonPilotCatalogue || Deno.env.get('RESTAURANT_LIGHT_V12_TEST_COMMON_CATALOGUE') === 'true')
  const fastOuting = publicHelpeat && publicCriteriaE
    && (storagePilot || publicStorage || Deno.env.get('HELPEAT_OUTING_FAST_READ') === 'true')
  const storageBucket = storagePilot || publicStorage ? 'helpeat-outing-regional-v2'
    : fastOuting ? Deno.env.get('HELPEAT_OUTING_STORAGE_BUCKET') : undefined
  return restaurantV12Handler({
    async authorize(request,audience) {
      const context = await requireUser(request)
      if (!publicHelpeat && !pilotIds.has(context.user.id)) throw Error('FORBIDDEN')
      if (audience.kind==='home') {
        if (test || publicHelpeat) throw Error('FORBIDDEN')
        await assertMembership(context.client,context.user.id,audience.organization,['owner','admin','manager'])
        return {user:context.user.id,scope:'home:'+audience.organization,organization:audience.organization}
      }
      if (context.user.is_anonymous) throw Error('FORBIDDEN')
      if (storagePilot) {
        const {data,error} = await context.client.rpc('helpeat_outing_storage_access')
        if (error || data?.userId!==context.user.id || data?.bucket!==storageBucket) throw Error('FORBIDDEN')
      } else {
        const {data,error} = await context.client.rpc('helpeat_google_user')
        if (error || data!==context.user.id) throw Error('FORBIDDEN')
      }
      return {user:context.user.id,scope:test?'helpeat:test':'helpeat',organization:null}
    },
    listZones: fastOuting ? async () => {
      const {data,error} = await adminClient.rpc('helpeat_outing_national_zones')
      if (error || !Array.isArray(data)) throw Error('UNAVAILABLE')
      return data
    } : publicHelpeat ? async () => {
      const {data,error} = await adminClient.rpc('helpeat_outing_zones')
      if (error) throw Error('UNAVAILABLE')
      return data
    } : undefined,
    preparePublicOuting: fastOuting ? (search,visitClock,request,record)=>{
      const url=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
      return storageBucket ? readStoredNationalOutingE(url,key,storageBucket,search,visitClock,request,record)
        : readNationalOutingE(url,key,search,visitClock,request,record)
    } : undefined,
    async catalogue(organization,language,record) {
      if (publicHelpeat && organization === null) {
        const read = publicSpecialtyD ? readPublishedOutingD : readMeasuredOutingCatalogue
        return read(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,language,record)
      }
      if ((commonCatalogue || projection) && organization === null) {
        const source = commonCatalogue ? 'helpeat_outing_catalog' : 'restaurant_light_v12_test_projected_source'
        const {data,error} = await adminClient.rpc(source,{p_language:language}).single()
        const catalogue = (data as {catalogue:Catalogue} | null)?.catalogue
        if (error || !catalogue) throw Error('UNAVAILABLE')
        return catalogue
      }
      const {data,error} = organization === null
        ? await adminClient.rpc('restaurant_light_v12_helpeat_source',{p_language:language})
        : await adminClient.rpc('restaurant_light_v12_source',{p_organization:organization,p_language:language})
      if (error || !data) throw Error('UNAVAILABLE')
      return data
    },
    async reserve(user,hash) {
      const {data,error} = await adminClient.rpc('restaurant_light_v12_reserve',{p_user:user,p_hash:hash})
      if (error || !data) throw Error('UNAVAILABLE')
      return data
    },
    async finish(id,result,metrics) {
      const {data,error} = await adminClient.rpc('restaurant_light_v12_finish',{p_id:id,p_result:result,p_metrics:metrics})
      if (error || !data) throw Error('UNAVAILABLE')
    },
    async recordSearch(user,search) {
      const {error} = await adminClient.rpc('restaurant_light_v12_log',{p_user:user,p_search:search})
      if (error) throw Error('UNAVAILABLE')
    },
    providerKey: () => Deno.env.get('RESTAURANT_LIGHT_V12_AI_ENABLED')==='true' ? Deno.env.get('OPENAI_API_KEY') ?? '' : '',
    channel: test ? 'test' : undefined,
    cacheVersion: 'retained-review-ratings-v1',
    testInputFormat: test && Deno.env.get('RESTAURANT_LIGHT_V12_TEST_INPUT_FORMAT') === 'compact_v1' ? 'compact_v1' : undefined,
    testConciseReason: test && Deno.env.get('RESTAURANT_LIGHT_V12_TEST_CONCISE_REASON') === 'true',
    testCatalogueV14: v14,
    publicHelpeat,
    publicSpecialtyD,
    publicCriteriaE,
    continueLegacyOutings:publicStorage,
    model: Deno.env.get('RESTAURANT_LIGHT_V12_MODEL')==='terra' ? 'terra' : 'sol',
    prices: (() => {
      const [input,cached,output] = ['INPUT','CACHED_INPUT','OUTPUT'].map(field=>{
        const value = Deno.env.get('RESTAURANT_LIGHT_V12_USD_PER_MTOK_'+field)
        return value ? Number(value) : NaN
      })
      return [input,cached,output].every(value=>Number.isFinite(value) && value>=0) ? {input,cached,output} : undefined
    })(),
  })
}
