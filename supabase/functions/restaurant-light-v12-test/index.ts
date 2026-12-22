import { createRestaurantLightV12Edge } from '../_shared/restaurant-light-v12-edge.ts'

const pilot = createRestaurantLightV12Edge({test:true,useCommonPilotCatalogue:true})
const publicHelpeat = createRestaurantLightV12Edge({
  publicHelpeat:true,publicSpecialtyD:true,publicCriteriaE:true,publicStorage:true,
})

Deno.serve(request => {
  const path = new URL(request.url).pathname
  return path === '/public' || path.endsWith('/restaurant-light-v12-test/public')
    ? publicHelpeat(request)
    : pilot(request)
})
