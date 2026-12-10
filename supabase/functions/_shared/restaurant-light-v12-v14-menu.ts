import type { RestaurantSource } from './restaurant-light-v12.ts'

export const culinaryWords = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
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
export const v14CategoryLabels = Object.values(families).flatMap(({labels})=>labels)
export const v14CategoryKey = (label: string) => familyLabels.get(culinaryWords(label))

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
export function v14Menu(venue: RestaurantSource, locale: Locale, safeText: (label: string)=>string) {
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
    const key = culinaryWords(clean)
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
  const lookup = new Set<string>(menu.map(culinaryWords))
  const primaryNames = new Set(lookup)
  if (normalized) for (const label of [...labels(normalized.vi),...labels(normalized.fr)]) {
    const key = culinaryWords(cleanMenuLabel(label))
    if (key) primaryNames.add(key)
  }
  for (const term of venue.menu ?? []) {
    const key = culinaryWords(cleanMenuLabel(term.name))
    if (!key || !primaryNames.has(key)) continue
    for (const alias of term.aliases ?? []) {
      if (typeof alias === 'string') {
        const normalizedAlias = culinaryWords(cleanMenuLabel(alias))
        if (normalizedAlias) lookup.add(normalizedAlias)
      }
    }
  }
  return { menu, lookup:[...new Set([...primaryNames,...lookup])], before:input.length, dropped, changes,
    source:normalized ? 'v14' as const : 'active_legacy' as const }
}

type CulinaryQuery = { dish:{key:string;label:string}[]; categories:string[] }
export const foodTiers = ['category','specialty','menu'] as const
export type FoodTier = typeof foodTiers[number]
type TieredVenue = Pick<RestaurantSource,'type'|'cuisines'|'categoryLabels'|'dishSpecialty'|'specialties'>
export function foodEvidence(venue: TieredVenue, menu: string[], query: CulinaryQuery, categoryKey: (label: string)=>string) {
  // A more specific documented dish takes precedence over broad family mentions in the same phrase.
  const specific = query.dish.filter(dish=>!v14CategoryKey(dish.label) && !query.categories.includes(categoryKey(dish.label)))
  const hasSpecific = (value: string) => specific.some(dish=>hasPhrase(value,dish.key) || hasPhrase(value,dish.label))
  const matchesCategory = (label: string) => specific.length
    ? specific.some(dish=>[dish.key,dish.label].includes(culinaryWords(label)))
    : query.categories.includes(categoryKey(label))
  const matchesDish = (value: string) => specific.length ? hasSpecific(value) : query.categories.some(key=>
    categoryKey(value)===key || (Object.hasOwn(families,key) ? hasFamilyDish(value,key) : hasPhrase(value,key)))
  const category = [venue.type ?? '',...(venue.cuisines ?? []),...(venue.categoryLabels ?? [])].some(matchesCategory)
  const specialty = [venue.dishSpecialty ?? '',...(venue.specialties ?? [])].map(culinaryWords).some(matchesDish)
  return {category,specialty,menu:menu.some(matchesDish)}
}
