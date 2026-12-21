import type { RestaurantSource } from './restaurant-light-v12.ts'

export const culinaryWords = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
export const culinaryKey = (text: string) => text.normalize('NFC').toLowerCase()
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
export const ambiguousPlainCulinaryWords = new Set(['sua','hau','chay','ca'])
const hasPhrase = (text: string, term: string) => Boolean(term) && (' ' + text + ' ').includes(' ' + term + ' ')

const families = {
  seafood: {
    labels: ['seafood','seafood restaurant','hải sản','nhà hàng hải sản','fruits de mer','restaurant de fruits de mer'],
    menu: ['hải sản','cá hồi','cá mú','cá chim','cá bớp','cá ngừ','cá chẽm','tôm','cua','ghẹ','mực','bạch tuộc',
      'hàu','nghêu','sò','ốc','sứa','lobster','shrimp','prawn','crab','crawfish','squid','octopus','oyster',
      'clam','mussel','salmon','tuna','sea bass','crevette','homard','calamar','saumon'],
  },
  pizza: {
    labels: ['pizza','pizzeria','pizza restaurant','nhà hàng pizza'],
    menu: ['pizza','margherita','diavola','quattro formaggi','quattro stagioni','capricciosa'],
  },
  steak: {
    labels: ['steak','steak house','steakhouse','bít tết','bò bít tết','nhà hàng bít tết','restaurant de grillades à l’américaine'],
    menu: ['steak','bít tết','beefsteak','ribeye','rib eye','t bone','tomahawk','picanha','chateaubriand','striploin'],
  },
  japanese: {
    labels: ['japanese','japanese restaurant','món nhật','nhật bản','nhà hàng nhật','nhà hàng nhật bản','japonais','restaurant japonais','cuisine japonaise'],
    menu: ['sushi','sashimi','nigiri','maki','tempura','yakitori','udon','ramen','tonkatsu','okonomiyaki','takoyaki','shabu shabu'],
  },
  vegetarian: {
    labels: ['vegetarian','vegetarian restaurant','vegan','vegan restaurant','chay','món chay','nhà hàng chay','quán chay',
      'thuần chay','végétarien','végétarienne','restaurant végétarien','cuisine végétarienne','restaurant végétalien'],
    menu: ['chay','vegetarian','vegan','végétarien','végétarienne','végétalien','végétalienne'],
  },
}
const familyLabels = new Map(Object.entries(families).flatMap(([family, {labels}]) =>
  labels.map(label => [culinaryWords(label),family])))
const exactFamilyLabels = new Map(Object.entries(families).flatMap(([family,{labels}]) =>
  labels.map(label=>[culinaryKey(label),family])))
export const v14CategoryLabels = Object.values(families).flatMap(({labels})=>labels)
export const v14CategoryKey = (label: string, accentSensitive = false) => {
  if (!accentSensitive) return familyLabels.get(culinaryWords(label))
  const key = culinaryKey(label)
  if (ambiguousPlainCulinaryWords.has(key)) return undefined
  return exactFamilyLabels.get(key) ?? (key===culinaryWords(key) ? familyLabels.get(key) : undefined)
}

// Explicit unaccented culinary expressions with enough context to distinguish
// homographs. Isolated tokens such as "ca", "hau" and "sua" provide no proof.
const unaccentedSeafood = [
  'hai san','ca hoi','ca mu','ca chim','ca bop','ca ngu','ca chem','bach tuoc',
  'tom hum','tom tit','cua bien','ghe xanh','muc ong','muc la','so diep','hau nuong mo hanh',
]
const unaccentedVegetarian = ['mon chay','thuan chay','nha hang chay','quan chay']

export function hasVietnameseVegetarianPhrase(value: string) {
  const tokens = value.split(' ')
  return unaccentedVegetarian.some(alias=>hasPhrase(value,alias)) || tokens.some((token,index)=>
    token==='chay' && index > 0 && tokens[index-1]!==culinaryWords(tokens[index-1]))
}

function exactFamilyDish(label: string,key: string,recognizeVeg: boolean): boolean {
  const value = culinaryKey(label)
  const plain = culinaryWords(label)
  if (key === 'vegetarian') {
    // "com chay" may be crispy rice or vegetarian rice. In a Vietnamese
    // label with tones, only the literal token "chay" is vegetarian evidence.
    const clear = hasVietnameseVegetarianPhrase(value)
    const explicit = /\b(?:vegetarian|vegetarien(?:ne)?|vegan(?:e)?|vegetalien(?:ne)?)\b/.test(plain)
    if (/\b(?:khong chay|non vegetarian|non vegan)\b/.test(plain)) return false
    return clear || explicit || (recognizeVeg && reviewedVegetarian(label,true) && !hasPhrase(plain,'chay'))
  }
  const family = families[key as keyof typeof families]
  if (!family) return false
  if (key === 'seafood') {
    return !exactFamilyDish(label,'vegetarian',true) && (
      family.menu.some(term=>hasPhrase(value,culinaryKey(term)))
      || unaccentedSeafood.some(term=>hasPhrase(value,term)))
  }
  return family.menu.some(term=>hasPhrase(value,culinaryKey(term)))
}

function hasFamilyDish(text: string, key: string) {
  const family = families[key as keyof typeof families]
  if (!family || !family.menu.some(label=>hasPhrase(text,culinaryWords(label)))) return false
  if (key === 'vegetarian' && /\b(?:khong chay|non vegetarian|non vegan)\b/.test(text)) return false
  if (key === 'seafood' || key === 'steak') {
    if (hasFamilyDish(text,'vegetarian')) return false
    if (key === 'steak' && /\b(?:fish|salmon|tuna|ca) steak\b/.test(text)) return false
  }
  return true
}
export const hasVegetarianDish = (menu: string[]) => menu.some(label=>
  v14CategoryKey(label) !== 'vegetarian' && hasFamilyDish(label,'vegetarian'))

function reviewedVegetarian(label: string, recognizeVeg = false) {
  const plain = culinaryWords(label)
  const explicitOption = /^(?:mix(?:ed)? )?(?:veg|veggie|plant based)\s+\p{L}/u.test(plain) || /\bvege\b/.test(plain)
  if (recognizeVeg && explicitOption
    && !/\b(?:non veg|meat|pork|beef|bacon|chicken|fish|seafood|shrimp|crab|ga|thit|heo|tom|cua)\b/.test(plain)
    && !/^(?:veg|veggie|plant based|vege) (?:menu|section|options|category)\b/.test(plain)) return true
  if (!hasFamilyDish(plain,'vegetarian')) return false
  // Flattening the tones would also match cháy (toasted/burnt) and chảy (melted).
  return /(?:^|[^\p{L}\p{M}])chay(?=$|[^\p{L}\p{M}])/iu.test(label.normalize('NFC'))
    || /\b(?:vegetarian|vegetarien(?:ne)?|vegan(?:e)?|vegetalien(?:ne)?)\b/.test(plain)
}

function reviewedSteak(label: string) {
  const plain = culinaryWords(label)
  if (!families.steak.menu.some(term=>hasPhrase(plain,culinaryWords(term))) || reviewedVegetarian(label)) return false
  if (/^(?:pho|bun|mien|mi|hu tieu|salad|carpaccio|tartare)\b/.test(plain)
    || /\b(?:banh mi|sandwich|burger|hamburger|ham bo go|steak (?:carpaccio|tartare|salad|(?:and )?cheese))\b/.test(plain)) return false
  const fish = /\b(?:ca hoi|ca ngu|ca chem|fish|salmon|tuna|sea bass|saumon|thon|poisson)\b/.test(plain)
  return !fish || /(?:^|[^\p{L}\p{M}])bò(?=$|[^\p{L}\p{M}])/iu.test(label.normalize('NFC'))
    || /\b(?:beef|ribeye|rib eye|striploin|t bone|picanha|angus|tomahawk)\b/.test(plain)
}

export const hasReviewedVegetarianDish = (menu: string[], recognizeVeg = false, accentSensitive = false) => menu.some(label=>
  v14CategoryKey(label,accentSensitive) !== 'vegetarian' && (accentSensitive
    ? exactFamilyDish(label,'vegetarian',recognizeVeg) : reviewedVegetarian(label,recognizeVeg)))

const weight = String.raw`\d+(?:[.,]\d+)?\s*(?:kg|grams?|gr|g)\b`
const weightRange = String.raw`${weight}(?:\s*[/–-]\s*${weight})*`
const weights = new RegExp(String.raw`(?:\(\s*${weightRange}\s*\)|\b${weightRange})`, 'giu')
const menuNumber = /^(?:#\s*\d{1,4}\s*[.):\-–]?\s*|(?:món số|n[°º])\s*\d{1,4}\s*[.):\-–]?\s*|(?:[A-Z]{0,3}\d{1,3})[.):]\s+)/iu
const portions = /\s*(?:\(\s*(?:\d{1,2}\s*(?:người|phần|miếng|pcs?\.?|p)|size\s*[smlx]{1,3}|[smlx]{1,3})\s*\)|\bsize\s*[smlx]{1,3})\s*$/iu
const translation = /\s*[([|/–-]\s*(?:tiếng anh|tiếng pháp|english|français|translation|en|fr)\s*:\s*.+$/iu
const repeatedSeparators = /\s*[/|·–-]\s*$/
const tradeOnly = /^(?:size\s*[smlx]{1,3}|\d{1,2}\s*(?:người|phần|miếng|pcs?)(?:\s*-\s*\d+\s*k)?|\d+\s*(?:k|vnd|đ))$/iu

/** Remove presentation metadata while keeping the published culinary name. */
export function cleanMenuLabel(label: string) {
  const original = label.trim()
  const clean = original.replace(menuNumber,'').replace(translation,'').replace(weights,' ')
    .replace(portions,'').replace(repeatedSeparators,'').replace(/\s+([,.;])/g,'$1')
    .replace(/\(\s+/g,'(').replace(/\s+\)/g,')')
    .replace(/\s+/g,' ').trim().replace(/[,;]\s*$/,'')
  return culinaryWords(clean) && !tradeOnly.test(clean) ? clean : ''
}

type Locale = 'vi' | 'fr'
const labels = (menu: string[] | undefined) => Array.isArray(menu) ? menu.filter(label=>typeof label==='string') : []
export function v14Menu(venue: RestaurantSource, locale: Locale, safeText: (label: string)=>string, accentSensitive = false) {
  const keyOf = accentSensitive ? culinaryKey : culinaryWords
  const normalized = venue.menuCleanupPilot
  // Language arrays are sorted separately by the source and cannot be matched by array index.
  const input = normalized ? labels(normalized[locale] ?? normalized.vi ?? normalized.fr)
    : (venue.menu ?? []).map(term=>term.name)
  const terms = new Map<string, string>()
  const dropped = { duplicate:0, commercialOnly:0, condensed:0 }
  const changes: { reason:keyof typeof dropped; before:string; after:string|null }[] = []
  for (const value of input) {
    const before = safeText(value)
    const clean = safeText(cleanMenuLabel(value))
    const key = keyOf(clean)
    if (!key) {
      dropped.commercialOnly++
      changes.push({reason:'commercialOnly',before,after:null})
      continue
    }
    const existing = terms.get(key)
    if (existing) {
      dropped.duplicate++
      changes.push({reason:'duplicate',before,after:existing})
      continue
    }
    terms.set(key,clean)
    if (clean !== before) {
      dropped.condensed++
      changes.push({reason:'condensed',before,after:clean})
    }
  }
  const menu = [...terms.values()]
  const lookup = new Set<string>(menu.map(keyOf))
  const published = new Set(menu)
  const primaryNames = new Set(lookup)
  if (normalized) for (const label of [...labels(normalized.vi),...labels(normalized.fr)]) {
    const clean = safeText(cleanMenuLabel(label))
    const key = keyOf(clean)
    if (key) {
      primaryNames.add(key)
      published.add(clean)
    }
  }
  for (const term of venue.menu ?? []) {
    const key = keyOf(cleanMenuLabel(term.name))
    if (!key || !primaryNames.has(key)) continue
    for (const alias of term.aliases ?? []) {
      if (typeof alias === 'string') {
        const normalizedAlias = keyOf(cleanMenuLabel(alias))
        if (!normalizedAlias) continue
        if (accentSensitive && (ambiguousPlainCulinaryWords.has(normalizedAlias)
          || (normalizedAlias!==key && culinaryWords(normalizedAlias)===culinaryWords(key)))) continue
        lookup.add(normalizedAlias)
      }
    }
  }
  return { menu, lookup:[...new Set([...primaryNames,...lookup])], published:[...published],
    before:input.length, dropped, changes,
    source:normalized ? 'v14' as const : 'active_legacy' as const }
}

type CulinaryQuery = { dish:{key:string;label:string}[]; categories:string[] }
export const foodTiers = ['category','specialty','menu'] as const
export type FoodTier = typeof foodTiers[number]
type TieredVenue = Pick<RestaurantSource,'type'|'cuisines'|'categoryLabels'|'dishSpecialty'|'specialties'>
export function foodEvidence(venue: TieredVenue, menu: string[], query: CulinaryQuery,
  categoryKey: (label: string)=>string, reviewedMenu?: string[], recognizeVeg = false, accentSensitive = false) {
  if (!query.dish.length && !query.categories.length) return {category:[],specialty:[],menu:[]}
  const keyOf = accentSensitive ? culinaryKey : culinaryWords
  // A more specific documented dish takes precedence over broad family mentions in the same phrase.
  const specific = query.dish.filter(dish=>!v14CategoryKey(dish.label,accentSensitive) && !query.categories.includes(categoryKey(dish.label)))
  const hasSpecific = (value: string) => specific.some(dish=>hasPhrase(value,dish.key) || hasPhrase(value,dish.label))
  const matchesCategory = (label: string) => {
    if (specific.length) return specific.some(dish=>[dish.key,dish.label].includes(keyOf(label)))
    const key = categoryKey(label)
    return query.categories.includes(key) && (!reviewedMenu || key !== 'vegetarian'
      || (accentSensitive ? exactFamilyDish(label,key,true) : reviewedVegetarian(label)))
  }
  const matchesKey = (label: string,key: string, isMenu: boolean) => {
    const value = culinaryWords(label)
    if (accentSensitive && key==='vegetarian') {
      return exactFamilyDish(label,key,recognizeVeg && isMenu) && (!isMenu || v14CategoryKey(label,true)!=='vegetarian')
    }
    if (accentSensitive && key==='seafood') return categoryKey(label)===key || exactFamilyDish(label,key,recognizeVeg)
    if (reviewedMenu && key === 'vegetarian') {
      return reviewedVegetarian(label,recognizeVeg && isMenu) && (!isMenu || v14CategoryKey(label) !== 'vegetarian')
    }
    if (reviewedMenu && key === 'steak') {
      const heading = ['steak','steakhouse','steak house'].includes(value)
        || (label.includes('|') && hasPhrase(value,'steak') && hasPhrase(value,'bit tet'))
      return reviewedSteak(label) && (!isMenu || !heading)
    }
    if (accentSensitive) return categoryKey(label)===key
      || (Object.hasOwn(families,key) ? exactFamilyDish(label,key,recognizeVeg) : hasPhrase(keyOf(label),key))
    return categoryKey(value)===key || (Object.hasOwn(families,key) ? hasFamilyDish(value,key) : hasPhrase(value,key))
  }
  const category = [venue.type ?? '',...(venue.cuisines ?? []),...(venue.categoryLabels ?? [])].filter(matchesCategory)
  const specialty = [venue.dishSpecialty ?? '',...(venue.specialties ?? [])].filter(label=>specific.length
    ? hasSpecific(keyOf(label)) : query.categories.some(key=>matchesKey(label,key,false)))
  const menuMatches = specific.length ? menu.filter(hasSpecific) : query.categories.flatMap(key=>
    (reviewedMenu && (accentSensitive || key === 'steak' || key === 'vegetarian') ? reviewedMenu : menu)
      .filter(label=>matchesKey(label,key,true)))
  return {category,specialty,menu:[...new Set(menuMatches)]}
}
