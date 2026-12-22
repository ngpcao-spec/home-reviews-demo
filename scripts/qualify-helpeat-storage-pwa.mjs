import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'

const [playwrightEntry,output,credentialFile]=process.argv.slice(2)
assert(playwrightEntry&&output&&credentialFile)
const {chromium,webkit,devices}=await import(pathToFileURL(playwrightEntry).href)
const config=JSON.parse(await readFile(credentialFile,'utf8'))
assert.equal(config.project,'jyymmmbzfdxyhocucarv')
assert(config.worker.length>=32)
const local='http://127.0.0.1:4189'
const app=local+'/helpeat/?mode=real#outing'
const productionOrigin='https://ihuztjkblywzjdruusdj.supabase.co'
const testRoute='https://jyymmmbzfdxyhocucarv.supabase.co/functions/v1/helpeat-storage-final-test'
const publication='a34226b0-c72b-4b78-a235-33f9d51c0bd3'
const visit='2026-12-23T19:00'
const point={latitude:10.75,longitude:106.75}

const actor='00000000-0000-4000-8000-000000000037'
const user={id:actor,aud:'authenticated',role:'authenticated',email:'helpeat-test@example.invalid',
  app_metadata:{provider:'google',providers:['google']},user_metadata:{full_name:'Helpeat Test'},is_anonymous:false}
const encoded=data=>Buffer.from(JSON.stringify(data)).toString('base64url')
const expires=Math.floor(Date.now()/1000)+3600
const session={user,expires_at:expires,expires_in:3600,token_type:'bearer',refresh_token:'synthetic',access_token:
  `${encoded({alg:'HS256',typ:'JWT'})}.${encoded({sub:actor,iss:productionOrigin+'/auth/v1',exp:expires,aud:'authenticated',
    role:'authenticated',app_metadata:user.app_metadata,is_anonymous:false,amr:[{method:'oauth'}]})}.c3ludGhldGlj`}
const cards=result=>[...result.main,...result.alternatives]
const ids=result=>cards(result).map(venue=>venue.id)
const resultRows=[]

async function recipe(engine,device,locale) {
  const browser=await engine.launch({headless:true,...(engine===chromium?{args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']}: {})})
  const context=await browser.newContext({...devices[device],
    ...(engine===chromium?{defaultBrowserType:undefined}:{}),locale,ignoreHTTPSErrors:true,reducedMotion:'reduce',
    serviceWorkers:'block',geolocation:point,permissions:['geolocation']})
  const searches=[],errors=[],mapNetwork=new Set(),checks=[]
  await context.addInitScript(value=>localStorage.setItem('helpeat-supabase-auth-v1',JSON.stringify(value)),session)
  await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url())
    if(url.origin===local) return route.continue()
    if(url.hostname==='tiles.openfreemap.org') return route.continue()
    const json=(data,status=200,headers={})=>route.fulfill({status,json:data,headers:{
      'access-control-allow-origin':local,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS',...headers}})
    if(url.origin!==productionOrigin) return route.abort('blockedbyclient')
    // Intercept every production-origin request before it reaches the network.
    if(request.method()==='OPTIONS') return json(null,204)
    if(url.pathname==='/auth/v1/user') return json(user)
    if(url.pathname==='/rest/v1/helpeat_profiles') return json([{locale,zone:'Hồ Chí Minh'}])
    if(url.pathname==='/rest/v1/helpeat_notification_settings') return json([])
    if(url.pathname==='/functions/v1/restaurant-light-v12-test/public'||url.pathname==='/functions/v1/restaurant-light-v12') {
      const input=request.postDataJSON()
      const reply=await fetch(testRoute,{method:'POST',redirect:'error',
        headers:{authorization:'Bearer '+config.worker,'content-type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(25000)})
      const body=await reply.json().catch(()=>null)
      if(input.action!=='zones'&&input.action!=='access') searches.push({input,body,status:reply.status,mock:reply.headers.get('x-helpeat-qualification')})
      return json(body,reply.status)
    }
    return json([])
  })
  const page=await context.newPage()
  page.on('pageerror',error=>errors.push(error.message))
  page.on('response',response=>{
    const url=new URL(response.url())
    if(url.hostname==='tiles.openfreemap.org'&&response.ok()) mapNetwork.add(url.pathname)
  })
  const form=page.locator('#outing-v12-form')
  const cardSelector='.outing-restaurant'
  const visibleIds=()=>page.locator(cardSelector).evaluateAll(nodes=>nodes.map(node=>node.id.replace('outing-restaurant-','')))
  const markers=()=>page.locator('[data-outing-map] [data-restaurant-marker]').evaluateAll(nodes=>nodes.map(node=>node.dataset.restaurantMarker))
  const descriptions={vi:'Nhà hàng ấm cúng',fr:'Restaurant chaleureux'}
  const expectedAsk=locale==='vi'?descriptions.vi:descriptions.fr
  const clicked=button=>form.locator(button)
  const check=(name,details={})=>checks.push({name,...details})

  async function search(fields,expectedRequests) {
    await form.locator('[name=mode]').selectOption(fields.mode??'zone')
    if(fields.mode!=='gps') await form.locator('[name=zone]').fill(fields.zone??'Hồ Chí Minh')
    await form.locator('[name=moment]').selectOption(fields.moment??'dinner')
    await form.locator('[name=date]').fill(fields.date??'2026-12-23')
    if(fields.time) await form.locator('[name=time]').fill(fields.time)
    await form.locator('[name=wish]').fill(fields.wish??expectedAsk)
    await clicked('button.primary').click()
    if(expectedRequests) await page.waitForFunction(count=>globalThis.helpeatTestResponses>=count,expectedRequests,{timeout:30000})
  }

  page.on('response',async response=>{
    if(response.url().startsWith(productionOrigin+'/functions/v1/restaurant-light-v12')) {
      try {
        const body=response.request().postDataJSON()
        if(body.action!=='zones'&&body.action!=='access') await page.evaluate(()=>{
          globalThis.helpeatTestResponses=(globalThis.helpeatTestResponses??0)+1
        })
      } catch { /* Navigation can close the synthetic client. */ }
    }
  })

  try {
    await page.goto(app,{waitUntil:'domcontentloaded',timeout:30000})
    await form.waitFor({timeout:20000})
    await search({},1)
    const first=searches[0]
    assert(first?.status===200&&first.mock==='simulated-terra'&&first.body.source==='ai')
    assert.equal(first.body.cataloguePublication,publication)
    assert.equal(first.input.visitDateTime,visit)
    assert.equal(first.input.locale,locale)
    await page.locator(cardSelector).first().waitFor()
    assert.deepEqual(await visibleIds(),ids(first.body))
    assert((await form.locator('[data-outing-visit]').innerText()).includes('19:00'))
    assert.equal(mapNetwork.size,0)
    check('résultats sur Storage et horaire affiché',{count:ids(first.body).length})

    await page.locator('[data-action=outing-map]').click()
    await page.locator('[data-outing-map] .daily-map[data-state=ready]').waitFor({timeout:18000})
    const expectedMarkers=cards(first.body).filter(venue=>venue.coordinates).map(venue=>venue.id)
    assert.deepEqual((await markers()).sort(),expectedMarkers.sort())
    await page.locator('[data-outing-map] [data-restaurant-marker]').first().click()
    const marker=await page.locator('[data-outing-map-restaurant]').getAttribute('data-outing-map-restaurant')
    assert(expectedMarkers.includes(marker))
    const directions=await page.locator('[data-outing-map] a[href^="https://www.google.com/maps/dir/"]').getAttribute('href')
    assert(new URL(directions).searchParams.get('destination'))
    await page.locator('[data-action=outing-map-detail]').click()
    await page.locator('#outing-restaurant-'+marker).waitFor()
    assert(mapNetwork.has('/styles/liberty'))
    assert.equal(searches.length,1)
    check('carte Liberty, marqueurs, fiche et itinéraire',{markers:expectedMarkers.length,requests:mapNetwork.size})

    for(let current=1;current<=2;current++){
      await page.locator('[data-action=outing-more]').click()
      await page.waitForFunction(n=>document.querySelectorAll('.outing-result-batch').length===n,current+1,{timeout:30000})
      const latest=searches[current]
      const previous=searches.slice(0,current).flatMap(x=>cards(x.body))
      assert.equal(latest.input.cataloguePublication,publication)
      assert.equal(latest.input.visitDateTime,visit)
      assert.deepEqual(latest.input.seen,previous.map(item=>item.id))
      assert.deepEqual(latest.input.seenPlaceIds,[...new Set(previous.map(item=>item.placeId).filter(Boolean))])
      const all=searches.slice(0,current+1).flatMap(x=>ids(x.body))
      assert.equal(all.length,new Set(all).size)
      assert.deepEqual(await visibleIds(),all)
    }
    check('deux recherches supplémentaires à la suite et exclusions cumulatives',{count:(await visibleIds()).length})
    await page.locator('[data-action=outing-map]').click()
    await page.locator('[data-outing-map] .daily-map[data-state=ready]').waitFor({timeout:18000})
    assert.deepEqual((await markers()).sort(),searches.flatMap(x=>cards(x.body)).filter(venue=>venue.coordinates).map(venue=>venue.id).sort())
    await page.locator('[data-action=outing-list]').first().click()
    assert.equal(searches.length,3)
    check('carte mise à jour et basculement sans nouvelle recherche')

    await search({mode:'gps',wish:'Tôm nướng'},4)
    const gps=searches[3]
    assert(gps.status===200&&gps.body.source==='ai'&&cards(gps.body).some(venue=>venue.suggestedDishes.length&&venue.distanceKm!=null))
    assert.deepEqual(gps.input.origin,point)
    assert(!gps.input.cataloguePublication&&gps.input.seen.length===0)
    await page.locator('[data-action=outing-map]').click()
    await page.locator('[data-outing-map] .daily-map[data-state=ready]').waitFor({timeout:18000})
    await page.locator('[data-outing-map] [data-locate]').click()
    await page.locator('[data-outing-map] [data-locate]:not([disabled])').waitFor()
    assert.equal(searches.length,4)
    check('GPS autorisé, plat documenté, distance et recentrage')
    await page.locator('[data-action=outing-list]').first().click()

    await page.evaluate(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{
      getCurrentPosition:(_,reject)=>reject({code:1,message:'Permission denied in test'}),
    }}))
    await search({mode:'gps'},0)
    await page.getByText(locale==='vi'?'Không lấy được vị trí. Hãy chọn khu vực khác.':
      'Position indisponible. Choisissez une autre zone.',{exact:true}).waitFor()
    assert.equal(searches.length,4)
    await search({moment:'custom',time:'04:30'},5)
    assert.equal(searches[4].input.visitDateTime,'2026-12-23T04:30')
    assert.equal(searches[4].body.moment,'2026-12-23T04:30')
    assert((await form.locator('[data-outing-visit]').innerText()).includes('04:30'))
    check('GPS refusé, repli vers la zone et heure personnalisée')
    return {engine:engine.name(),device,locale,passed:true,checks,errors}
  } catch(error) {
    await page.screenshot({path:path.join(output,'pwa-'+engine.name()+'-failure.png')}).catch(()=>{})
    return {engine:engine.name(),device,locale,passed:false,checks,errors,problem:String(error),form:await form.count(),
      location:page.url(),visible:(await page.locator('body').innerText().catch(()=> '')).slice(0,900),
      seen:searches.map(r=>[r.input.mode,r.input.action,r.status,r.body?.error]),mapNetwork:[...mapNetwork].slice(0,20)}
  } finally {await browser.close()}
}

for(const [engine,device,locale] of [[chromium,'iPhone 13','vi'],[webkit,'iPad Pro 11','fr']]) {
  try {resultRows.push(await recipe(engine,device,locale))}
  catch(error) {resultRows.push({engine:engine.name(),device,locale,passed:false,problem:String(error)})}
  await writeFile(path.join(output,'pwa-browser.json'),JSON.stringify(resultRows,null,2)+'\n')
}
console.log(JSON.stringify(resultRows))
assert(resultRows.every(row=>row.passed))
