import { expect, test } from '@playwright/test'

const userId = '11111111-1111-4111-8111-111111111111'
const organizationId = '22222222-2222-4222-8222-222222222222'
const venue = {
  id: '33333333-3333-4333-8333-333333333333', name: 'Quán du port', address: '5 Thái Nguyên, Nha Trang',
  menu_id: 'saved-menu', menu_lines: 14, menu_date: '2026-11-27T10:00:00Z',
  total_reviews: 24, rating: 4.7, restaurant_type: 'street_food', menu_profile: 'specialized',
  specialty: 'Bánh cuốn', specialty_source: 'manual', eligibility: 'eligible', zone: 'Khánh Hòa',
  classification_enabled: true, classification_status: null, classification_error: null, collection_block: null,
}
const counts = { offered: 4, selected: 2, confirmed: 1 }
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

for (const language of ['fr', 'vi'] as const) test(`administration mobile ${language} verifies navigation, isolation and a saved-menu request`, async ({ page }, testInfo) => {
  const vi = language === 'vi'
  const title = vi ? 'Quản trị' : 'Administration'
  const globalReads: string[] = []
  const actions: unknown[] = []
  const unexpected: string[] = []
  let allowed = false
  await page.route(/https:\/\/.*/, async route => {
    const request = route.request()
    const url = new URL(request.url())
    const last = url.pathname.split('/').at(-1)
    const send = (json: unknown, status = 200) => route.fulfill({ json, status, headers: { 'access-control-allow-origin': '*' } })
    if (url.origin !== 'https://auth-fixture.supabase.co') {
      unexpected.push(url.pathname)
      return route.abort()
    }
    if (last === 'user') return send({
      id: userId, aud: 'authenticated', role: 'authenticated', email: 'fixture@example.test',
      app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
    })
    if (last === 'profiles') return send([{ preferred_language: language }])
    if (last === 'organizations') return send([{ id: organizationId, monitoring_interval_hours: 12 }])
    if (last === 'notification_preferences') return send([{ notification_onboarding_seen: true, notification_permission_status: 'denied' }])
    if (last === 'home_reviews_admin_access') return send(allowed)
    if (last === 'home_reviews_admin_menu_action') {
      if (!allowed) return send({ code: '42501', message: 'ADMIN_REQUIRED' }, 403)
      actions.push(request.postDataJSON())
      return send('queued')
    }
    if (last === 'home_reviews_admin_snapshot' || last === 'home_reviews_dish_statistics') {
      if (!allowed) return send({ code: '42501', message: 'ADMIN_REQUIRED' }, 403)
      globalReads.push(last)
      const body = request.postDataJSON()
      if (last === 'home_reviews_dish_statistics') return send({
        since: '2026-11-28', periodObserved: true, ...counts, total: 1,
        zones: ['Khánh Hòa'], venues: [{ id: venue.id, name: venue.name }],
        rows: [{ dish_key: 'banh cuon', name: 'Bánh cuốn', venue_id: body.p_dish ? venue.id : null,
          venue_name: body.p_dish ? venue.name : null, ...counts }],
      })
      if (body.p_view === 'overview') return send({
        active: 1, missing: 0, queued: 0, running: 0, uncertain: 0, failures: 0, rainminerUsd: null,
        unpricedCollections: 1, classificationsWithUsage: 0, classificationsWithoutPrice: 1,
      })
      return send(body.p_view === 'restaurants' ? { rows: [venue], total: 1 } : { rows: [], total: 0 })
    }
    return send([])
  })
  await page.routeWebSocket(/wss:\/\/.*/, socket => socket.close())
  const token = encode({ alg: 'HS256', typ: 'JWT' }) + '.'
    + encode({ sub: userId, exp: Math.floor(Date.now() / 1000) + 3600, role: 'authenticated' }) + '.fixture'
  await page.goto('/tests/e2e/fixtures/auth-app.html#access_token=' + token + '&refresh_token=fixture&expires_in=3600&token_type=bearer&sb=')
  await expect(page.getByRole('heading', { name: 'HOME Reviews' })).toBeVisible()
  const appUrl = new URL(page.url())
  await page.goto(appUrl.pathname + '#/plus/administration')
  await expect(page.getByRole('alert')).toContainText(vi ? 'chỉ dành cho' : 'réservée aux administrateurs')
  expect(globalReads).toEqual([])

  allowed = true
  await page.goto(appUrl.pathname + '#/plus')
  await page.reload()
  await page.getByRole('link', { name: new RegExp(title) }).click()
  const adminTabs = page.getByRole('navigation', { name: title })
  await expect(adminTabs.getByRole('button')).toHaveCount(4)
  await adminTabs.getByRole('button', { name: vi ? 'Cơ sở' : 'Restaurants', exact: true }).click()
  await expect(page.getByRole('heading', { name: venue.name })).toBeVisible()
  await expect(page.getByRole('button', { name: vi ? 'Thu thập thực đơn' : 'Récupérer le menu', exact: true })).toBeEnabled()
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: vi ? 'Phân loại thực đơn đã lưu' : 'Classer le menu enregistré', exact: true }).click()
  await expect.poll(() => actions).toEqual([{
    p_establishment: venue.id, p_action: 'prepare_classification', p_reference: 'saved-menu', p_confirm_paid: false,
  }])
  await adminTabs.getByRole('button', { name: vi ? 'Món ăn và gợi ý' : 'Plats et recommandations' }).click()
  await page.getByRole('button', { name: 'Bánh cuốn', exact: true }).click()
  await expect(page.getByRole('rowheader', { name: venue.name })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(unexpected).toEqual([])
  await page.screenshot({ path: testInfo.outputPath(`admin-${language}.png`), fullPage: true })
})
