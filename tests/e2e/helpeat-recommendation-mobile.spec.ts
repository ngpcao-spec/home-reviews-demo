import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { createServer, type ViteDevServer } from 'vite'

const helpeatRoot = process.env.HELPEAT_E2E_ROOT
const frontendUrl = 'http://127.0.0.1:4187/helpeat/'
const apiUrl = 'https://helpeat-fixture.supabase.co'
const userId = '11111111-1111-4111-8111-111111111111'
const venueId = '22222222-2222-4222-8222-222222222222'
const dishId = '33333333-3333-4333-8333-333333333333'
const date = '2026-11-30'
const user = { id: userId, aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'google' },
  user_metadata: {}, created_at: '2026-11-01T00:00:00Z' }
let frontend: ViteDevServer

test.use({ serviceWorkers: 'block' })
test.skip(!helpeatRoot, 'Set HELPEAT_E2E_ROOT to the Helpeat checkout to test both apps locally')

test.beforeAll(async () => {
  frontend = await createServer({
    configFile: false, root: resolve(helpeatRoot!, 'public'), base: '/helpeat/',
    server: { host: '127.0.0.1', port: 4187, strictPort: true },
    define: { __HELPEAT_STATIC_DEMO__: 'true',
      __HELPEAT_REAL_CONFIG__: JSON.stringify({ url: apiUrl, key: 'sb_publishable_fixture' }) },
  })
  await frontend.listen()
})
test.afterAll(async () => { await frontend?.close() })

test('a visible daily suggestion keeps one impression, and its meal can be confirmed and replaced on mobile', async ({ page }, info) => {
  const encode = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')
  const claims = { sub: userId, role: 'authenticated', app_metadata: user.app_metadata, amr: [{ method: 'oauth' }],
    exp: Math.floor(Date.parse(date + 'T08:00:00Z') / 1000) }
  const accessToken = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode(claims) + '.fixture'
  await page.clock.setFixedTime(new Date(date + 'T04:00:00Z'))
  await page.addInitScript(({ session }) => {
    localStorage.setItem('helpeat-supabase-auth-v1', JSON.stringify(session))
  }, { session: { user, access_token: accessToken, refresh_token: 'fixture', expires_at: claims.exp } })

  type Meal = { meal_date: string; meal_slot: string; status: string; helpeat_meal_items: { position: number; name: string }[] }
  type Origin = { date: string; slot: string; dish: string; venue: string }
  let meal: Meal | null = null
  const impressions = new Set<string>()
  const selections: Origin[] = []
  const unexpected: string[] = []
  let visibilityRequests = 0
  await page.route(/https:\/\/.*/, async route => {
    const request = route.request()
    const url = new URL(request.url())
    const send = (json: unknown) => route.fulfill({ json, status: 200, headers: { 'access-control-allow-origin': '*' } })
    if (url.origin !== apiUrl) { unexpected.push(url.hostname); return route.abort() }
    switch (url.pathname.split('/').at(-1)) {
      case 'user': return send(user)
      case 'helpeat_profiles': return send([{ locale: 'fr', zone: 'Khánh Hòa' }])
      case 'helpeat_notification_settings': return send([])
      case 'helpeat-meal-notifications':
        expect(request.postDataJSON()).toMatchObject({ action: 'status' })
        return send({ enabled: false, onboarding: 'later' })
      case 'helpeat_catalog': return send({ source: 'HOME Reviews', version: 1, restaurants: [{
        id: venueId, name: 'Quán du port', zone: 'Khánh Hòa', venueType: 'street_food', specialty: 'Phở',
        dishes: [{ id: dishId, enabled: true, name: 'Phở', priceVnd: 50000 }],
      }] })
      case 'helpeat_meals': return send(meal ? [meal] : [])
      case 'helpeat_habits': return send([])
      case 'helpeat-daily': return send({ state: 'fallback' })
      case 'helpeat_record_recommendation_views': {
        visibilityRequests += 1
        const body = request.postDataJSON() as { p_date: string; p_slot: string; p_pairs: { dish: string; venue: string }[] }
        for (const pair of body.p_pairs) impressions.add(JSON.stringify([userId,body.p_date,body.p_slot,pair.dish,pair.venue]))
        return send(null)
      }
      case 'helpeat_save_recommended_meal': {
        const body = request.postDataJSON() as { p_date: string; p_slot: string; p_status: string; p_dishes: string[]; p_suggestion: Origin | null }
        meal = { meal_date: body.p_date, meal_slot: body.p_slot, status: body.p_status,
          helpeat_meal_items: body.p_dishes.map((name, position) => ({ name, position })) }
        if (body.p_suggestion) selections.push(body.p_suggestion)
        return send('44444444-4444-4444-8444-444444444444')
      }
      default: unexpected.push(url.pathname); return route.abort()
    }
  })

  await page.goto(frontendUrl + '?mode=real#today')
  const card = page.getByRole('link', { name: /Phở.*Quán du port/ })
  await expect(card).toBeVisible()
  await card.scrollIntoViewIfNeeded()
  await expect.poll(() => impressions.size).toBe(1)
  await page.reload()
  await card.scrollIntoViewIfNeeded()
  await expect.poll(() => visibilityRequests).toBeGreaterThanOrEqual(2)
  expect(impressions.size).toBe(1)
  await card.click()
  expect(selections).toHaveLength(0)
  await page.getByRole('button', { name: 'Garder en tête' }).click()
  await expect.poll(() => meal?.status).toBe('planned')
  expect(selections).toEqual([{ date, slot: 'lunch', dish: dishId, venue: venueId }])
  await page.getByRole('button', { name: 'Oui', exact: true }).click()
  await expect.poll(() => meal?.status).toBe('confirmed')
  await page.getByRole('button', { name: 'Modifier', exact: true }).click()
  await page.getByRole('dialog').locator('input[name="dish"]').fill('Bún bò')
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click()
  await expect.poll(() => meal?.helpeat_meal_items.map(item => item.name)).toEqual(['Bún bò'])
  expect(selections).toHaveLength(1)
  expect(impressions.size).toBe(1)
  expect(unexpected).toEqual([])
  await page.screenshot({ path: info.outputPath('helpeat-repas-confirme.png'), fullPage: true })
})
