import { createRestaurantLightV12Edge } from '../_shared/restaurant-light-v12-edge.ts'

Deno.serve(createRestaurantLightV12Edge(true, true))
