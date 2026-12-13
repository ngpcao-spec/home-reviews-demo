import {expect,test} from '@playwright/test'
import {readFileSync} from 'node:fs'
import type {resumeHarness} from './fixtures/resume-supabase'

// Optional local-only production fixture; never commit customer review contents.
const fixture=process.env.NOTIFICATION_REVIEW_FIXTURE?JSON.parse(readFileSync(process.env.NOTIFICATION_REVIEW_FIXTURE,'utf8')):{
  name:'Restaurant de test',review:{id:'notification-review',original_text:'服务很慢',text:'服务很慢',published_at:'2026-10-03T15:31:53.227Z',
    review_translations:[{language:'vi',translated_text:'Phục vụ rất chậm'}]},
  notifications:[{id:'notice-test',review_id:'notification-review',establishment_id:'place-account-a',type:'new_negative_review',body:'服务很慢',severity:'high',created_at:'2026-10-03T20:21:07.157Z'}],
}
test('notification and review list show identical localized text and Google age',async({page},testInfo)=>{
  await page.route(/https:\/\/.*/,route=>route.abort())
  await page.clock.install({time:new Date('2026-10-03T23:00:00Z')})
  await page.addInitScript(value=>{
    localStorage.setItem('notification-review-fixture',JSON.stringify(value))
    localStorage.setItem('review-details-language','vi')
  },fixture)
  await page.goto('/tests/e2e/fixtures/resume.html#/notifications')
  const translated=fixture.review.review_translations[0].translated_text
  await expect(page.locator('.notification-item p')).toHaveText(translated)
  await expect(page.locator('.notification-meta')).toContainText('2★ · 7 giờ trước')
  await expect(page.locator('.notification-item')).toContainText(fixture.name)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await page.screenshot({path:testInfo.outputPath('notifications.png'),fullPage:true})
  await page.goto('/tests/e2e/fixtures/resume.html#/avis')
  await expect(page.locator('.review-row p').first()).toHaveText(translated)
  await expect(page.locator('.review-meta').first()).toContainText('7 giờ trước')
  await page.screenshot({path:testInfo.outputPath('reviews.png'),fullPage:true})
  expect(await page.evaluate(()=> (window as unknown as {resumeHarness:{invocations:string[]}}).resumeHarness.invocations)).toEqual([])
})
test('missing Google date uses notification date, not review import date',async({page})=>{
  await page.route(/https:\/\/.*/,route=>route.abort())
  await page.clock.install({time:new Date('2026-10-03T23:00:00Z')})
  await page.addInitScript(value=>{
    localStorage.setItem('notification-review-fixture',JSON.stringify({...value,review:{...value.review,published_at:null}}))
    localStorage.setItem('review-details-language','vi')
  },fixture)
  await page.goto('/tests/e2e/fixtures/resume.html#/notifications')
  await expect(page.locator('.notification-meta')).toContainText('2★ · 2 giờ trước')
})

test('reads only notification previews and waits for the selected French draft before allowing reply actions',async({page})=>{
  await page.route(/https:\/\/.*/,route=>route.abort())
  await page.addInitScript(()=>{
    localStorage.setItem('review-details-language','fr')
    localStorage.setItem('notification-review-fixture',JSON.stringify({
      name:'Restaurant des notifications',
      review:{id:'notice-review',original_text:'Service lent',text:'Service lent',
        review_reply_drafts:[
          {language:'fr',draft_text:'Brouillon français enregistré',ai_status:'completed',draft_version:2},
          {language:'vi',draft_text:'Bản nháp tiếng Việt',ai_status:'completed',draft_version:1},
        ]},
      otherReviews:Array.from({length:29},(_,i)=>({id:'other-review-'+String(i).padStart(2,'0')})),
      notifications:[{id:'notice-one',review_id:'notice-review',establishment_id:'place-account-a',type:'new_negative_review',
        body:'Service lent',severity:'high',created_at:'2026-10-03T20:21:07Z'}],
    }))
  })
  const url='/tests/e2e/fixtures/resume.html'
  await page.goto(url+'#/')
  await expect(page.getByText('Restaurant des notifications').first()).toBeVisible()
  await expect.poll(()=>page.evaluate(()=>window.resumeHarness.reviewReads.map(r=>r.name))).toEqual(['home_review_overview','home_review_feed'])
  await expect(page.locator('.home-summary')).toContainText('30')
  await expect(page.locator('.review-row')).toHaveCount(5)

  await page.goto(url+'#/avis')
  await expect(page.locator('.review-row')).toHaveCount(25)
  await page.getByRole('button',{name:'Charger plus d’avis'}).click()
  await expect(page.locator('.review-row')).toHaveCount(30)
  expect(await page.evaluate(()=>window.resumeHarness.reviewReads.some(r=>r.name==='home_review_feed'&&r.filters.p_before_id))).toBe(true)

  await page.goto(url+'#/notifications')
  const notification=page.locator('.notification-item')
  await expect(notification.locator('p')).toHaveText('Service lent')
  const reads=()=>page.evaluate(()=> (window as {resumeHarness:typeof resumeHarness}).resumeHarness.reviewReads.filter(r=>r.name==='reviews'))
  expect(await reads()).toEqual([expect.objectContaining({filters:{id:['notice-review']}})])
  expect((await reads())[0].select).not.toContain('review_reply_drafts')
  await page.evaluate(()=>{window.resumeHarness.detailDelay=1200})
  await notification.click()
  await expect(page).toHaveURL(/#\/avis\/notice-review$/)
  await expect(page.locator('textarea')).toHaveCount(0)
  expect(await page.evaluate(()=>window.resumeHarness.invocations)).toEqual([])
  await expect(page.locator('textarea')).toHaveValue('Brouillon français enregistré')
  const requests=await reads()
  expect(requests).toHaveLength(2)
  expect(requests[1].filters).toEqual({id:'notice-review','review_reply_drafts.language':'fr'})
  expect(requests[1].select).toContain('review_reply_drafts(')
  expect(await page.evaluate(()=>window.resumeHarness.invocations)).toEqual([])
})
