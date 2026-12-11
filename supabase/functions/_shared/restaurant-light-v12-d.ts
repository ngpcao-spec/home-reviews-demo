import type { Catalogue, RestaurantSource } from './restaurant-light-v12.ts'
import { privateReportText } from './recommendation-report-facts.ts'
import { cleanMenuLabel, culinaryKey, culinaryWords, foodEvidence, hasReviewedVegetarianDish, v14Menu } from './restaurant-light-v12-v14-menu.ts'

export const lightV12DCache = 'menu-v14-d-3'
type Locale = 'vi'|'fr'
type Family = keyof typeof labels
const labels = {
  seafood: ['hải sản','seafood','fruits de mer','nhà hàng hải sản','restaurant de fruits de mer','quán hải sản'],
  pizza: ['pizza','pizzeria','nhà hàng pizza','pizza restaurant'],
  pinsa: ['pinsa','pinseria','nhà hàng pinsa'],
  steak: ['steak','steakhouse','steak house','nhà hàng bít tết','restaurant de grillades à l’américaine'],
  barbecue: ['barbecue','bbq','texas bbq','nhà hàng món nướng','restaurant de grillades','nhà hàng bbq'],
  vegetarian: ['vegetarian','vegan','chay','quán chay','nhà hàng chay','vegetarian restaurant','vegan restaurant',
    'restaurant végétarien','restaurant végétalien','thuần chay'],
  pho: ['phở','nhà hàng phở','quán phở','pho restaurant','restaurant de phở'],
  banh_canh: ['bánh canh','quán bánh canh','nhà hàng bánh canh'],
  bun_cha: ['bún chả','quán bún chả'],
  nem_nuong: ['nem nướng','quán nem nướng'],
  japanese: ['japanese','japanese restaurant','nhà hàng nhật bản','nhà hàng nhật','restaurant japonais'],
  vietnamese: ['vietnamese','vietnamese restaurant','nhà hàng việt nam','restaurant vietnamien'],
  indian: ['indian','indian restaurant','nhà hàng ấn độ','restaurant indien'],
  italian: ['italian','italian restaurant','nhà hàng ý','restaurant italien'],
  korean: ['korean','korean restaurant','nhà hàng hàn quốc','restaurant coréen'],
} as const
const families = Object.keys(labels) as Family[]
const familyByLabel = new Map(families.flatMap(family=>labels[family].map(label=>[culinaryKey(label),family] as const)))
const aliasesByPlain = new Map([...familyByLabel].map(([label,family])=>[culinaryWords(label),family]))
const has = (text:string,phrase:string) => (' '+text+' ').includes(' '+phrase+' ')
const unique = <T>(values:T[]) => [...new Set(values)]
const categoryFamily = (label:string) => {
  const key = culinaryKey(label)
  return familyByLabel.get(key) ?? (key===culinaryWords(key) ? aliasesByPlain.get(key) : undefined)
}
export const safeMenuTextD = (value:string) => privateReportText(value,true).text.trim()
const originalTitle = (label:string) => label.replace(/^\s*#?\d{1,4}\s*[.):–-]\s*/u,'')

type Original = {row:number; name:string|null; category:string|null}
export type MenuPublicationD = {
  establishmentId:string; publicationId:string
  offers:{dishId:string; display:Partial<Record<Locale,string>>; variantOf?:string|null; originals:Original[]}[]
}
type DishD = {label:string; families:Family[]; dishId?:string; originals?:Original[]; variantOf?:string}
export type SpecialtyD = {
  state:'confirmed'|'uncertain'|'not_demonstrated'
  proofs:{source:'name'|'google_category'|'recorded_specialty'|'menu_item'|'menu_section'|'conflict'; label:string}[]
}
export type CulinaryProjectionD = {
  publicationId:string|null; specialties:Partial<Record<Family,SpecialtyD>>; menu:Record<Locale,DishD[]>
}
type Venue = RestaurantSource & {culinaryD:CulinaryProjectionD}

const specialistName = {
  seafood: /(?:^| )(?:hải sản|seafood|fruits de mer)(?: |$)/u,
  pizza: /(?:^| )(?:pizza|pizzeria)(?: |$)/u,
  pinsa: /^(?:pinsa|pinseria)(?: |$)/u,
  steak: /(?:^| )(?:steakhouse|steak house|nhà hàng bít tết)(?: |$)/u,
  barbecue: /(?:^| )(?:bbq|barbecue|nhà hàng món nướng)(?: |$)/u,
  vegetarian: /(?:^| )(?:chay|vegetarian|vegan|végétarien|végétalien)(?: |$)/u,
  pho: /(?:^| )(?:phở|pho)(?: |$)/u,
  banh_canh: /(?:^| )bánh canh(?: |$)/u,
  bun_cha: /(?:^| )bún chả(?: |$)/u,
  nem_nuong: /(?:^| )nem nướng(?: |$)/u,
} satisfies Partial<Record<Family,RegExp>>
const focal: ReadonlySet<Family> = new Set(['seafood','pizza','pinsa','steak','barbecue','vegetarian','pho','banh_canh','bun_cha','nem_nuong'])
const obviousMeat = /(?:^| )(?:chicken|beef|pork|fish|shrimp|prawn|crab|bacon|lamb|mutton|seafood|trứng|thịt|bò|heo|gà|cá|tôm|cua|hải sản|poulet|bœuf|porc|poisson)(?: |$)/u
const vegetarianHeading = /^(?:(?:veg|vegetarian|veggie|vegan) (?:curry|curries|main course|starters|soups|dishes)|món (?:thuần )?chay|thực đơn (?:thuần )?chay|plats végétariens|vegetarian|vegan)$/u
const sectionFamilies: Partial<Record<Family,RegExp>> = {
  vegetarian: vegetarianHeading,
  pizza: /^(?:(?:(?:classic|traditional|signature) )?pizzas?|pizzas artisanales|bánh pizza)$/u,
  pinsa: /^(?:pinsa|pinse|pinsa romana)$/u,
  steak: /^(?:steak|steaks|beef steaks|bít tết|bò bít tết|steaks de bœuf)$/u,
  seafood: /^(?:seafood|fruits de mer|hải sản|món hải sản)$/u,
  barbecue: /^(?:bbq|barbecue|texas bbq|thịt nướng|món nướng)$/u,
  pho: /^(?:phở|phở bò|pho)$/u,
}
const genericHeadings = /^(?:pizza|pizzas|seafood|hải sản|fruits de mer|nhà hàng|vegetarian|vegan|veg menu|menu|món (?:thuần )?chay|steaks|steak|barbecue|bbq)$/u
const proofCategories = ['seafood','pizza','steak','japanese'] as const
const cuts = /(?:^| )(?:entrecôte|côte de bœuf|côte de boeuf|faux filet|filet mignon|sirloin|tenderloin|flank steak|porterhouse|new york strip)(?: |$)/u
const steakAsIngredient = /^(?:phở|pho|bún|bun|miến|mì|hủ tiếu|hu tieu|salad|salade|sandwich|burger|carpaccio|tartare)(?: |$)/u
const shrimp = /(?:^| )(?:tôm|crevettes?|gambas|prawns?|shrimps?)(?: |$)/u
const shrimpWithoutTones = /(?:^| )tom (?:(?:su|the|hum|tit) )?(?:nuong|hap|chien|rang)(?: |$)/u
const otherCrustaceans = /(?:^| )(?:tôm (?:hùm|tít|tích|mũ ni)|tom (?:hum|tit|tich|mu ni)|bề bề|bê bê|mantis (?:shrimps?|prawns?)|lobsters?|homards?|langoustes?|langoustines?|écrevisses?|crayfish)(?: |$)/u
const grilledShrimp = /(?:^| )(?:tôm(?: (?:sú|thẻ|đất|biển|sắt|tươi))?(?: xiên)? nướng|tom(?: (?:su|the|dat|bien|sat|tuoi))?(?: xien)? nuong|(?:grilled|chargrilled|barbecued|bbq) (?:(?:tiger|king|jumbo) )?(?:shrimps?|prawns?|gambas)|(?:shrimps?|prawns?|crevettes?|gambas) (?:grilled|chargrilled|grillé(?:e|es|s)?|bbq))(?: |$)/u
const grilledLobster = /(?:^| )(?:tôm hùm nướng|tom hum nuong|(?:grilled|chargrilled|bbq) lobsters?|(?:homards?|langoustes?) grillé(?:e|es|s)?)(?: |$)/u
const grilledMantisShrimp = /(?:^| )(?:tôm (?:tít|tích) nướng|tom (?:tit|tich) nuong|bề bề nướng|be be nuong|(?:grilled|chargrilled|bbq) mantis (?:shrimps?|prawns?))(?: |$)/u
const differentlyCookedShrimp = /(?:^| )(?:tôm(?: (?:sú|thẻ|đất|biển|sắt))? (?:hấp|chiên|luộc|xào|rang)|tom(?: (?:su|the|dat|bien|sat))? (?:hap|chien|luoc|xao|rang)|(?:steamed|fried|boiled|sautéed) (?:(?:tiger|king|jumbo) )?(?:shrimps?|prawns?)|(?:crevettes?|gambas) (?:frites?|bouillies?|sautées?|vapeur))(?: |$)/u
const bareShrimp = /^(?:tôm|tom|crevettes?|gambas|prawns?|shrimps?)$/u
const differentSeafood = (label:string) => otherCrustaceans.test(label)
// The cooking verb must describe the shrimp, rather than another part of a menu entry.
const grilledPrawnMatches = (label:string) => grilledShrimp.test(label) && !differentSeafood(label)
export const mentionsOtherCrustaceanD = (label:string) => differentSeafood(culinaryKey(label))
const beef = /(?:^| )(?:bò|beef|bœuf|boeuf|ribeye|sirloin|tenderloin|entrecôte)(?: |$)/u
const meat = /(?:^| )(?:thịt|heo|gà|vịt|chicken|pork|duck|bacon|ham|lamb|mutton|pepperoni|salami|sausage|poulet|porc|canard|agneau|jambon|charcuterie)(?: |$)/u

function nameFamilies(value:string):Family[] {
  const key = culinaryKey(value)
  if (!key) return []
  const named = (Object.entries(specialistName) as [Family,RegExp][]).flatMap(([family,pattern])=>pattern.test(key)?[family]:[])
  if (key === culinaryWords(key) && /(?:^| )hai san(?: |$)/.test(key)) named.push('seafood')
  return named.filter(family=>family!=='vegetarian' || !/(?:^| )không chay(?: |$)/u.test(key))
}

function dishFamilies(value:string):Family[] {
  const key = culinaryKey(value)
  if (!key || genericHeadings.test(key)) return []
  const vegetarian = hasReviewedVegetarianDish([value],true,true)
    || /^(?:hamburger|burger|sandwich|pizza) chay(?: |$)/u.test(key)
  const found: Family[] = nameFamilies(value).filter(family=>family!=='steak' && family!=='vegetarian')
  if (shrimp.test(key) || shrimpWithoutTones.test(key) || differentSeafood(key)) found.push('seafood')
  for (const category of proofCategories) {
    // Recipe aliases such as Margherita alone can also refer to pinsa or other dishes.
    if (category==='pizza' && !has(key,'pizza')) continue
    if (foodEvidence({},[],{dish:[],categories:[category]},categoryFamilyOrKey,[value],true,true).menu.length) found.push(category)
  }
  if (cuts.test(key) && !vegetarian && !/(?:^| )(?:sandwich|burger|salade|salad|carpaccio)(?: |$)/u.test(key)) found.push('steak')
  if (/(?:^| )(?:teriyaki|tataki)(?: |$)/u.test(key)) found.push('japanese')
  if (vegetarian) found.push('vegetarian')
  return unique(found.filter(family=>!(family==='pizza' && found.includes('pinsa'))
    && !(family==='seafood' && (vegetarian || found.includes('vegetarian')))
    && !(family==='steak' && steakAsIngredient.test(key))))
}

function categoryFamilyOrKey(label:string) { return categoryFamily(label) ?? culinaryKey(label) }

function sectionMatches(category:string|null) {
  const key = culinaryKey(category??'')
  return (Object.entries(sectionFamilies) as [Family,RegExp][]).flatMap(([family,re])=>re.test(key)?[family]:[])
}

function attachMenu(venue:RestaurantSource, locale:Locale, publication:MenuPublicationD|undefined,
  sanitize:typeof safeMenuTextD, familiesOf:typeof dishFamilies, sectionsOf:typeof sectionMatches):DishD[] {
  const byDisplay = new Map<string,MenuPublicationD['offers']>()
  for (const offer of publication?.offers ?? []) {
    const label = offer.display[locale]
    if (!offer.dishId || !label || !offer.originals.length) continue
    const key = culinaryKey(sanitize(cleanMenuLabel(label)))
    const previous = byDisplay.get(key)
    if (previous) previous.push(offer)
    else byDisplay.set(key,[offer])
  }
  return v14Menu(venue,locale,sanitize,true).menu.map(label=>{
    const matches = byDisplay.get(culinaryKey(label)) ?? []
    const ids = unique(matches.map(offer=>offer.dishId))
    // Display collisions are not identities. Use original evidence only for
    // a unique offer in this venue and current, transaction-bound publication.
    const bound = ids.length===1 ? matches : []
    const originals = bound.flatMap(offer=>offer.originals)
    const base = unique(bound.flatMap(offer=>offer.variantOf?[offer.variantOf]:[]))
    const known = new Set([...familiesOf(label),...base.flatMap(familiesOf)])
    const sourceFamilies = originals.map(original=>{
      const name = originalTitle(original.name??'')
      const verified = familiesOf(name)
      return unique([...verified,...sectionsOf(original.category).filter(family=>
        family!=='vegetarian' || verified.includes('vegetarian') || !obviousMeat.test(culinaryKey(name+' '+label)))])
    })
    // A base offer can group several recipes. The shared display position
    // only inherits families that apply to every original recipe in the group.
    for (const family of sourceFamilies[0]??[]) {
      if (sourceFamilies.every(selected=>selected.includes(family))) known.add(family)
    }
    if (known.has('vegetarian') && originals.some((row,index)=>obviousMeat.test(culinaryKey(row.name??''))
      && !sourceFamilies[index].includes('vegetarian'))) known.delete('vegetarian')
    if (known.has('pinsa')) known.delete('pizza')
    if (known.has('vegetarian')) known.delete('seafood')
    return {label,families:[...known],...(bound.length?{dishId:ids[0],originals}:{}),
      ...(base.length===1?{variantOf:base[0]}:{})}
  })
}

function classify(venue:RestaurantSource, menu:DishD[], sectionsOf:typeof sectionMatches) {
  const name = specializationLabels(venue.name)
  const named = new Set(name.filter(family=>focal.has(family)))
  const designated = new Set(specializationLabels(venue.dishSpecialty??''))
  const explicit = new Set([...named,...[...designated].filter(family=>focal.has(family))])
  return Object.fromEntries(families.flatMap(family=>{
    const direct = [venue.dishSpecialty,...(venue.specialties??[])].filter((label):label is string=>Boolean(label)).filter(label=>{
      // Category-derived tags are recorded separately as category evidence.
      if (label!==venue.dishSpecialty && (venue.categoryLabels??[]).some(category=>categoryFamily(category)===family)) return false
      return categoryFamily(label)===family || (label===venue.dishSpecialty && designated.has(family))
    })
    const categories = (venue.categoryLabels??[]).filter(label=>categoryFamily(label)===family)
    const items = menu.filter(item=>item.families.includes(family))
    const sections = unique(items.flatMap(item=>item.originals??[]).flatMap(row=>
      row.category && sectionsOf(row.category).includes(family)?[row.category]:[]))
    const proofs:SpecialtyD['proofs'] = [
      ...(name.includes(family)?[{source:'name' as const,label:venue.name}]:[]),
      ...categories.map(label=>({source:'google_category' as const,label})),
      ...direct.map(label=>({source:'recorded_specialty' as const,label})),
      ...sections.slice(0,3).map(label=>({source:'menu_section' as const,label})),
      ...unique(items.map(item=>item.label)).slice(0,3).map(label=>({source:'menu_item' as const,label})),
    ]
    if (!proofs.length) return []
    const competingIdentity = focal.has(family) && explicit.size>0 && !explicit.has(family)
    const animalDish = family==='vegetarian' && menu.find(item=>!item.families.includes('vegetarian')
      && /(?:^| )(?:chicken|pork|beef|gà|heo|bò|poulet|porc|bœuf)(?: |$)/u.test(culinaryKey(item.label)))
    const contradiction = competingIdentity || Boolean(animalDish)
    if (competingIdentity) proofs.push({source:'conflict',label:venue.dishSpecialty??venue.name})
    if (animalDish) proofs.push({source:'conflict',label:animalDish.label})
    const identity = !animalDish && (name.includes(family) || (venue.dishSpecialty != null && direct.includes(venue.dishSpecialty)))
    const declared = categories.length > 0 || direct.length > 0
    const state:SpecialtyD['state'] = identity || (declared && !contradiction) ? 'confirmed'
      : declared || (sections.length>0 && !contradiction) ? 'uncertain' : 'not_demonstrated'
    return [[family,{state,proofs}]]
  })) as CulinaryProjectionD['specialties']
}

function specializationLabels(label:string):Family[] {
  const exact = categoryFamily(label)
  if (exact) return [exact]
  const names = nameFamilies(label)
  // A seafood ingredient in the name of a noodle or pizza specialist does
  // not make the business a seafood restaurant.
  return names.some(family=>['pho','banh_canh','bun_cha','nem_nuong','pizza','pinsa'].includes(family))
    ? names.filter(family=>family!=='seafood') : names
}

export function projectLightV12D(catalogue:Catalogue, publications:MenuPublicationD[]) {
  // The same display labels, original titles and section names recur in both
  // languages. Cache only within this build and retain each venue's own proof.
  const memoize = <K,V>(read:(key:K)=>V) => {
    const values=new Map<K,V>()
    return (key:K):V => {
      const known=values.get(key)
      if (known!==undefined) return known
      const value=read(key)
      values.set(key,value)
      return value
    }
  }
  const sanitize = memoize(safeMenuTextD)
  const familiesOf = memoize(dishFamilies)
  const sectionsOf = memoize(sectionMatches)
  const byVenue = new Map<string,MenuPublicationD|null>()
  for (const publication of publications) {
    byVenue.set(publication.establishmentId,byVenue.has(publication.establishmentId)?null:publication)
  }
  return { ...catalogue,restaurants:catalogue.restaurants.map((venue):Venue=>{
    const publication = byVenue.get(venue.id) ?? undefined
    const vi = attachMenu(venue,'vi',publication,sanitize,familiesOf,sectionsOf)
    const labels = venue.menuCleanupPilot
    const identicalLabels = !labels?.vi || !labels?.fr || (labels.vi.length===labels.fr.length
      && labels.vi.every((label,index)=>label===labels.fr[index]))
    const identicalProofs = !publication || publication.offers.every(offer=>offer.display.vi===offer.display.fr)
    const fr = identicalLabels && identicalProofs ? vi : attachMenu(venue,'fr',publication,sanitize,familiesOf,sectionsOf)
    const menu = {vi,fr}
    return {...venue,culinaryD:{publicationId:publication?.publicationId??null,
      specialties:classify(venue,[...vi,...fr],sectionsOf),menu}}
  }) }
}

export function specialtyD(venue:RestaurantSource, family:Family):SpecialtyD {
  return venue.culinaryD?.specialties[family] ?? {state:'not_demonstrated',proofs:[]}
}

export type CulinaryIntentD =
  | {kind:'specialist'; family:Family}
  | {kind:'dish'; family:Family; recipe?:'grilled_prawn'|'grilled_lobster'|'grilled_mantis_shrimp'|'beef_steak'|'beef_pho'|'pepperoni'|'paneer_butter'}
  | {kind:'menu'; terms:string[]}

const preparedSeafood = [
  ['pizza hải sản','seafood pizza','pizza aux fruits de mer'],
  ['mì xào hải sản','seafood fried noodles','nouilles sautées aux fruits de mer'],
  ['cơm chiên hải sản','seafood fried rice','riz sauté aux fruits de mer','riz aux fruits de mer'],
]

const exclusionTargets = {
  seafood: 'hải sản|hai san|fruits de mer|seafood',
  shrimp: 'tôm|tom|crevettes?|gambas|prawns?|shrimps?',
  beef: 'thịt bò|thit bo|bò|bœuf|boeuf|beef',
  meat: 'viande|meat|thịt|thit',
  pizza: 'pizzas?',
} as const
type Exclusion = keyof typeof exclusionTargets
const exclusionPrefixes = '(?:không|khong)(?: (?:muốn|muon|thích|thich|ăn|an|có|co|dùng|dung|chọn|chon))*|sans(?: aucun(?:e)?)?|(?:ne |n )?(?:(?:veux|veut|voulons|aime) )?pas(?: (?:manger|de|du|des|d|le|la|les))*|no|without'
const exclusionNames = Object.entries(exclusionTargets) as [Exclusion,string][]
const excludedPhrase = new RegExp(`(?:^|\\s)(${exclusionPrefixes}) (${exclusionNames.map(([,target])=>target).join('|')})(?= |$)`, 'gu')
const isTarget = (target:string, pattern:string) => new RegExp(`^(?:${pattern})$`,'u').test(target)

export function culinaryExclusionsD(wish:string) {
  const exclusions = new Set<Exclusion>()
  const positive = wish.split(/[,;.!?\n]+|\b(?:nhưng|nhung|mais|but)\b/iu).map(clause=>
    culinaryKey(clause).replace(excludedPhrase,(match,_prefix,target:string)=>{
      const exclusion = exclusionNames.find(([,pattern])=>isTarget(target,pattern))?.[0]
      if (exclusion) exclusions.add(exclusion)
      return exclusion ? ' ' : match
    }).trim()).filter(Boolean).join(', ')
  return {exclusions:[...exclusions],positive:exclusions.size ? positive : wish}
}

export function interpretLightV12D(wish:string):CulinaryIntentD|null {
  const clauses = culinaryExclusionsD(wish).positive.split(/[,;!?\n]+|\b(?:nhưng|nhung|mais|but)\b/iu)
    .map(clause=>culinaryKey(clause).split(/(?:^| )(?:(?:không|khong) (?!gian\b)|sans |pas de |je ne veux pas |without )/u)[0].trim())
  for (const clause of clauses) {
    const plain = culinaryWords(clause)
    const vi = (...phrases:string[]) => phrases.some(phrase=>has(clause,phrase)
      || has(clause,culinaryWords(phrase)))
    if (grilledPrawnMatches(clause)) {
      return {kind:'dish',family:'seafood',recipe:'grilled_prawn'}
    }
    if (grilledLobster.test(clause)) return {kind:'dish',family:'seafood',recipe:'grilled_lobster'}
    if (grilledMantisShrimp.test(clause)) return {kind:'dish',family:'seafood',recipe:'grilled_mantis_shrimp'}
    if (vi('phở bò','phở bắp bò','phở gầu bò','phở au bœuf','pho boeuf')) return {kind:'dish',family:'pho',recipe:'beef_pho'}
    if (vi('pepperoni')) return {kind:'dish',family:'pizza',recipe:'pepperoni'}
    if (vi('paneer butter masala')) return {kind:'dish',family:'vegetarian',recipe:'paneer_butter'}
    if (vi('món chay','plats végétariens','plat végétarien','option végétarienne')) return {kind:'dish',family:'vegetarian'}
    if (vi('nhà hàng bò bít tết','restaurant spécialisé en steak')) return {kind:'specialist',family:'steak'}
    if (vi('bò bít tết','steak de bœuf','beef steak')) return {kind:'dish',family:'steak',recipe:'beef_steak'}
    if (vi('bít tết') && !vi('nhà hàng bít tết')) return {kind:'dish',family:'steak'}
    const seafoodDish = preparedSeafood.find(terms=>vi(...terms))
    if (seafoodDish) return {kind:'menu',terms:seafoodDish}
    if (vi('món hải sản','có hải sản','có bán hải sản','phục vụ hải sản','qui sert des fruits de mer',
      'qui propose des fruits de mer','plats de fruits de mer','serves seafood','seafood dishes')) {
      return {kind:'dish',family:'seafood'}
    }
    const category = categoryFamily(clause)
    const isRestaurant = /\b(?:nha hang|quan|restaurant|resto|specialise|specialite|chuyen)\b/.test(plain)
    if (isRestaurant && category) return {kind:'specialist',family:category}
    if (vi('hải sản','fruits de mer','seafood')) return {kind:'specialist',family:'seafood'}
    if (vi('steakhouse','steak house')) return {kind:'specialist',family:'steak'}
    if (vi('pizzeria','nhà hàng pizza')) return {kind:'specialist',family:'pizza'}
    if (vi('pinseria','nhà hàng pinsa')) return {kind:'specialist',family:'pinsa'}
    if (['bbq','barbecue','texas bbq'].includes(plain)) return {kind:'specialist',family:'barbecue'}
    if (isRestaurant) for (const family of families) {
      if (labels[family].some(label=>label!=='chay' && vi(label))) return {kind:'specialist',family}
    }
    if (vi('món nhật','cuisine japonaise')) return {kind:'dish',family:'japanese'}
    if (vi('pizza')) return {kind:'dish',family:'pizza'}
    if (category && focal.has(category) && !['seafood','vegetarian'].includes(category)) return {kind:'dish',family:category}
  }
  return null
}

type RecipeEvidence = {matches:(label:string)=>boolean; conflicts?:(label:string)=>boolean}
const nonBeef = /(?:^| )(?:chay|vegetarian|vegan|pork|porc|heo|chicken|poulet|gà|lamb|agneau|cừu|tuna|thon|fish|poisson|cá|salmon|saumon)(?: |$)/u
const recipes:Record<NonNullable<Extract<CulinaryIntentD,{kind:'dish'}>['recipe']>,RecipeEvidence> = {
  grilled_prawn:{matches:grilledPrawnMatches,conflicts:key=>differentSeafood(key)
    || (differentlyCookedShrimp.test(key) && !grilledPrawnMatches(key))},
  grilled_lobster:{matches:key=>grilledLobster.test(key),conflicts:key=>grilledPrawnMatches(key) || grilledMantisShrimp.test(key)},
  grilled_mantis_shrimp:{matches:key=>grilledMantisShrimp.test(key),conflicts:key=>grilledPrawnMatches(key) || grilledLobster.test(key)},
  beef_steak:{matches:key=>beef.test(key) || cuts.test(key) || /(?:^| )(?:rib eye|striploin|picanha|t bone|angus|tomahawk)(?: |$)/u.test(key),
    conflicts:key=>nonBeef.test(key)},
  beef_pho:{matches:key=>/(?:^| )(?:bò|beef|bœuf|boeuf)(?: |$)/u.test(key),
    conflicts:key=>/(?:^| )(?:phở (?:gà|heo|chay)|chicken pho|pork pho|vegetarian pho|phở (?:au poulet|végétarien))(?: |$)/u.test(key)},
  pepperoni:{matches:key=>has(key,'pepperoni'),
    conflicts:key=>!has(key,'pizza') && /(?:^| )(?:pinsa|pasta|pâtes|salad|salade|sandwich|burger)(?: |$)/u.test(key)},
  paneer_butter:{matches:key=>has(key,'paneer butter masala'),conflicts:key=>nonBeef.test(key)
    && !/(?:^| )(?:chay|vegetarian|vegan)(?: |$)/u.test(key)},
}

const animalTargets = new Set<Exclusion>(['seafood','shrimp','beef','meat'])
const mockProtein = /(?:^| )(?:thịt )?(?:tôm|cua|ghẹ|cá|bò|heo|gà|vịt|hải sản) chay(?= |$)/gu
const distinctFromPizza = /^(?:phở|pho|bún riêu|bún chả|bánh canh|nem nướng|hủ tiếu|hu tieu)(?: |$)/u

export function excludedMenuPositionsD(venue:RestaurantSource, locale:Locale, menu:string[],
  exclusions:Exclusion[], positions?:number[]) {
  const assessment = {compatible:[] as number[], excluded:[] as number[], uncertain:[] as number[]}
  for (const ref of positions ?? menu.map((_,index)=>index+1)) {
    const dish = venue.culinaryD?.menu[locale][ref-1]
    if (!dish || dish.label!==menu[ref-1]) { assessment.uncertain.push(ref); continue }
    const labels = [dish.label,...(dish.originals??[]).map(row=>originalTitle(row.name??''))].filter(Boolean)
    const vegetarian = dish.families.includes('vegetarian')
    const negative = labels.map(label=>culinaryExclusionsD(label))
    const states = exclusions.map(exclusion=>{
      const contains = (key:string) => {
        switch (exclusion) {
          case 'seafood': return dishFamilies(key).includes('seafood') || shrimp.test(key)
            || /(?:^| )(?:hải sản|seafood|fruits de mer|cua|ghẹ|hàu|mực|sứa|cá biển|calamars?|huîtres?|crabs?|octopus|squid|mussels?|poulpe|seabass|salmon|saumon|tuna|thon)(?: |$)/u.test(key)
          case 'shrimp': return shrimp.test(key) || shrimpWithoutTones.test(key)
          case 'beef': return beef.test(key)
          case 'meat': return beef.test(key) || meat.test(key)
          case 'pizza': return has(key,'pizza')
        }
      }
      if (negative.some(({positive})=>{
        const key = culinaryKey(positive)
        // Remove only explicit imitation ingredients, not a whole recipe
        // which happens to mention a vegetarian side alongside meat.
        const literal = vegetarian && animalTargets.has(exclusion) ? key.replace(mockProtein,' ') : key
        return contains(literal)
      }) || (exclusion==='pizza' && dish.families.includes('pizza') && negative.every(item=>!item.exclusions.includes('pizza')))) {
        return 'excluded'
      }
      const witnesses = negative.length>1 ? negative.slice(1) : negative
      const documented = (vegetarian && animalTargets.has(exclusion)) || (exclusion==='pizza'
        && distinctFromPizza.test(culinaryKey(dish.label))
        && witnesses.every(item=>distinctFromPizza.test(culinaryKey(item.positive))))
      return documented || (witnesses.length && witnesses.every(item=>item.exclusions.includes(exclusion)))
        ? 'compatible' : 'uncertain'
    })
    const status = states.includes('excluded') ? 'excluded' : states.includes('uncertain') ? 'uncertain' : 'compatible'
    assessment[status].push(ref)
  }
  return assessment
}

export function menuMatchesD(venue:RestaurantSource, locale:Locale, intent:CulinaryIntentD) {
  return (venue.culinaryD?.menu[locale]??[]).flatMap((dish,index)=>{
    const label = culinaryKey(dish.label)
    const originals = dish.originals?.map(row=>culinaryKey(originalTitle(row.name??''))) ?? []
    const matches = (rule:RecipeEvidence) => ![label,...originals].some(name=>rule.conflicts?.(name))
      && (rule.matches(label) || (originals.length>0 && originals.every(rule.matches)))
    if (intent.kind==='menu') return matches({matches:name=>intent.terms.some(term=>has(name,term))})?[index+1]:[]
    if (!dish.families.includes(intent.family)) return []
    if (intent.kind==='specialist' && intent.family==='seafood' && bareShrimp.test(label)) return []
    if (intent.kind==='dish' && intent.recipe && !matches(recipes[intent.recipe])) return []
    return [index+1]
  })
}
