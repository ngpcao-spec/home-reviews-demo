import { afterEach, describe, expect, it, vi } from 'vitest'

const { requireUser } = vi.hoisted(() => ({ requireUser: vi.fn() }))
vi.mock('../../supabase/functions/_shared/auth.ts', () => ({ requireUser, assertMembership: vi.fn() }))
vi.mock('npm:@supabase/supabase-js@2.117.2', () => ({ createClient: vi.fn() }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

describe('Helpeat restaurant access', () => {
  it.each([
    { publicHelpeat: true, user: 'member', google: true, status: 200 },
    { publicHelpeat: true, user: 'member', google: false, status: 403 },
    { publicHelpeat: true, user: null, google: false, status: 401 },
    { publicHelpeat: false, user: 'member', google: true, status: 403 },
    { publicHelpeat: false, user: 'pilot', google: true, status: 200 },
  ])('returns $status for $user (public=$publicHelpeat, Google=$google)', async ({ publicHelpeat, user, google, status }) => {
    vi.resetModules()
    vi.stubGlobal('Deno', { env: { get: (name: string) => name === 'RESTAURANT_LIGHT_V12_PILOTS' ? 'pilot' : undefined } })
    if (user) {
      requireUser.mockResolvedValue({
        user: { id: user, is_anonymous: false },
        client: { rpc: vi.fn().mockResolvedValue({ data: google ? user : null, error: null }) },
      })
    } else requireUser.mockRejectedValue(new Error('UNAUTHORIZED'))

    const { createRestaurantLightV12Edge } = await import('../../supabase/functions/_shared/restaurant-light-v12-edge.ts')
    const handler = createRestaurantLightV12Edge({ test: !publicHelpeat, publicHelpeat })
    const response = await handler(new Request('https://fixture.test', {
      method: 'POST', body: JSON.stringify({ client: 'helpeat', action: 'access' }),
    }))

    expect(response.status).toBe(status)
  })

  it.each([
    { userId: 'member', bucket: 'helpeat-outing-regional-v2', status: 200 },
    { userId: 'member', bucket: null, status: 403 },
    { userId: 'other', bucket: 'helpeat-outing-regional-v2', status: 403 },
  ])('protects the Storage pilot with the server entitlement for $userId and bucket $bucket', async ({ userId, bucket, status }) => {
    vi.resetModules()
    vi.stubGlobal('Deno', { env: { get: () => undefined } })
    const rpc = vi.fn().mockResolvedValue({data: {userId,bucket},error: null})
    requireUser.mockResolvedValue({user: {id: 'member',is_anonymous: false},client: {rpc}})
    const { createRestaurantLightV12Edge } = await import('../../supabase/functions/_shared/restaurant-light-v12-edge.ts')
    const handler = createRestaurantLightV12Edge({publicHelpeat: true,publicSpecialtyD: true,publicCriteriaE: true,storagePilot: true})
    const response = await handler(new Request('https://fixture.test', {
      method: 'POST',body: JSON.stringify({client: 'helpeat',action: 'access',storageBucket: 'helpeat-outing-regional-v2'}),
    }))

    expect(response.status).toBe(status)
    expect(rpc).toHaveBeenCalledExactlyOnceWith('helpeat_outing_storage_access')
  })

  it.each([true, false])('uses the regular Google claim for public Storage (Google=%s)', async google => {
    vi.resetModules()
    vi.stubGlobal('Deno', { env: { get: () => undefined } })
    const rpc = vi.fn().mockResolvedValue({data: google ? 'member' : null,error: null})
    requireUser.mockResolvedValue({user: {id: 'member',is_anonymous: false},client: {rpc}})
    const { createRestaurantLightV12Edge } = await import('../../supabase/functions/_shared/restaurant-light-v12-edge.ts')
    const handler = createRestaurantLightV12Edge({publicHelpeat:true,publicSpecialtyD:true,publicCriteriaE:true,publicStorage:true})
    const response = await handler(new Request('https://fixture.test/public', {
      method:'POST',body: JSON.stringify({client:'helpeat',action:'access'}),
    }))
    expect(response.status).toBe(google ? 200 : 403)
    expect(rpc).toHaveBeenCalledExactlyOnceWith('helpeat_google_user')
  })
})
