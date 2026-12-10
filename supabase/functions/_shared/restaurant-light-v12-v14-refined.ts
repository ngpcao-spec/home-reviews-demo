import { culinaryKey, culinaryWords, v14CategoryKey } from './restaurant-light-v12-v14-menu.ts'

type Wish = {feature:string;expected:boolean}
type Fact = boolean | 'conflicted'
type Observation = {text:string}
type Status = {feature:string;state:string}

const relatedMenus: Record<string,RegExp> = {
  seafood: /\b(?:fish|poisson|ca)\b.*\b(?:nuong|chien|hap|sot|grilled|fried|poele)\b|\b(?:grilled|fried|poisson grille)\b.*\b(?:fish|ca|poisson)\b/,
  pizza: /\b(?:pinsa|focaccia|pasta|spaghetti|rigatoni|risotto|ravioli|lasagn(?:a|e)|tagliatelle|gnocchi)\b/,
  steak: /\b(?:bbq|barbecue|spareribs|ribs|suon nuong|grilled beef|bo nuong|hamburger steak|combo thit bo)\b/,
  japanese: /\b(?:teriyaki|tataki|korean bbq|korean barbecue|kimchi soup|kim chi jjigae|canh kim chi|com chien kim chi|com chien kimchi|bibimbap|bulgogi|tokbokki|gimbap|com tron han quoc)\b/,
}

const seafoodInContext = /(?:^| )(?:fish|poisson|cá|ca (?:hoi|mu|chim|bop|ngu|chem)) (?:.* )?(?:nướng|chiên|hấp|sốt|nuong|chien|hap|sot|grilled|fried|poêle)(?: |$)|(?:^| )(?:grilled|fried) (?:.* )?(?:fish|cá|poisson)(?: |$)/u
const steakInContext = /(?:^| )(?:bbq|barbecue|spareribs|ribs|sườn nướng|grilled beef|bò nướng|hamburger steak|combo thịt bò)(?: |$)/u

export function relatedMenuLabels(categories: string[], menu: string[], accentSensitive = false) {
  return menu.filter(label=>categories.some(category=>{
    const value=culinaryWords(label)
    const matches = accentSensitive && category==='seafood' ? seafoodInContext.test(culinaryKey(label))
      : accentSensitive && category==='steak' ? steakInContext.test(culinaryKey(label))
      : relatedMenus[category]?.test(value)
    return matches && !/\b(?:nuoc mam|fish sauce|soya sauce|an lien|mi goi|instant)\b/.test(value)
  }))
}

export function compareRelatedMenus(categories: string[], left: string[], right: string[]) {
  if (!categories.includes('japanese')) return 0
  const usesJapaneseStyle = (items: string[])=>items.some(label=>/\b(?:teriyaki|tataki)\b/.test(culinaryWords(label)))
  return Number(usesJapaneseStyle(right))-Number(usesJapaneseStyle(left))
}

const namedCuisines = new Set(['asian','chinese','european','french','indian','italian','japanese','korean','scandinavian','thai','vietnamese','western'])
const broad = new Set(['asian','european','western'])
const menuCuisine: [RegExp,string][] = [
  [/\b(?:pizza|pinsa|risotto)\b/,'italian'],
  [/\b(?:sushi|sashimi|teriyaki|tataki)\b/,'japanese'],
  [/\b(?:han quoc|kimchi|kim chi|bibimbap|bulgogi)\b/,'korean'],
  [/\b(?:bourguignon|bourguignonne|vol au vent|coquilles saint jacques)\b/,'french'],
  [/\b(?:bun|pho|com tam|banh canh|hu tieu)\b/,'vietnamese'],
]
export function cuisineGroups(declared: string[], specialties: string[], menu: string[], accentSensitive = false) {
  const known=declared.filter(label=>namedCuisines.has(label))
  const specific=known.filter(label=>!broad.has(label))
  if (specific.length) return specific
  const specialtyGroups = specialties.flatMap(label=>{
    const key=v14CategoryKey(label,accentSensitive)
    return key ? [key] : []
  })
  if (specialtyGroups.length) return [...new Set(specialtyGroups)]
  if (known.length) return known
  const dishes = menu.map(culinaryWords)
  return menuCuisine.flatMap(([pattern,key])=>{
    const matched = accentSensitive && key==='vietnamese'
      ? menu.some(label=>/(?:^| )(?:bún|phở|cơm tấm|bánh canh|hủ tiếu)(?: |$)/u.test(culinaryKey(label)))
      : dishes.some(label=>pattern.test(label))
    return matched ? [key] : []
  })
}

export function variedDiscovery<T extends {cuisines:string[];declaredCuisines:string[]}>(available: T[], resultCount: number) {
  const preferred = available.slice(0,3)
  const declared=(candidate:T)=>candidate.declaredCuisines.filter(cuisine=>namedCuisines.has(cuisine) && !broad.has(cuisine))
  const signature=(candidate:T)=>candidate.cuisines.filter(cuisine=>!broad.has(cuisine))
  for (const labels of [declared,signature]) {
    const covered = new Set(preferred.flatMap(labels))
    for (const candidate of available.slice(3)) {
      const cuisines=labels(candidate)
      if (!cuisines.some(cuisine=>!covered.has(cuisine))) continue
      preferred.push(candidate)
      cuisines.forEach(cuisine=>covered.add(cuisine))
    }
  }
  return [...new Set([...preferred,...available])].slice(0,Math.max(resultCount+1,new Set(preferred).size))
}

type Candidate = {r:{id:string};statuses:Status[];confirmed:number;contradicted:number;match:number}
export function candidatesWithDocumentedWishes<T extends Candidate>(main: T[], selected: T[],
  features: string[]) {
  const ranked = [...main].sort((a,b)=>b.confirmed-a.confirmed
    || a.contradicted-b.contradicted || b.match-a.match)
  const protectedIds = new Set(selected.map(candidate=>candidate.r.id))
  const additions:T[]=[]
  for (const feature of features) {
    const matches = ranked.filter(candidate=>candidate.statuses.some(status=>status.feature===feature && status.state==='known'))
    // Preserve two documented choices for a requested advantage when the culinary shortlist lacks them.
    const missing = Math.max(0,2-matches.filter(candidate=>protectedIds.has(candidate.r.id)).length)
    for (const candidate of matches.filter(candidate=>!protectedIds.has(candidate.r.id)).slice(0,missing)) {
      additions.push(candidate)
      protectedIds.add(candidate.r.id)
    }
  }
  return additions
}

const reviewTopics: Record<string,RegExp> = {
  quiet:/\b(?:tieng on|qua on|hoi on|am luong|lua chon nhac|tieng nhac|nhac song|nhac lon|nhac qua|loa|bruit|bruyant|musique|noise|noisy|loud|live music)\b/,
  live_music:/\b(?:nhac song|musique en direct|live music|concert)\b/,
  air_conditioning:/\b(?:may lanh|dieu hoa|climatisation|air conditioning)\b/,
  family_friendly:/\b(?:tre em|tre nho|gia dinh|enfant|enfants|famille|child|children|kids|family)\b/,
  kids:/\b(?:tre em|tre nho|enfant|enfants|child|children|kids)\b/,
  outdoor_seating:/\b(?:ngoai troi|san thuong|terrasse|terrace|outdoor seating)\b/,
  sea_view:/\b(?:view bien|nhin ra bien|vue mer|vue sur la mer|sea view)\b/,
  private_room:/\b(?:phong rieng|salle privee|private room)\b/,
  groups:/\b(?:nhom dong|nhom lon|grand groupe|grands groupes|large group)\b/,
  vegetarian_options:/\b(?:mon chay|vegetarien|vegetarian)\b/,
  vegan_options:/\b(?:thuan chay|vegetalien|vegan)\b/,
}

export function relevantCautions(wishes: Wish[], facts: Record<string, Fact>, negatives: Observation[]) {
  const positiveWishes=wishes.filter(wish=>wish.expected).map(wish=>wish.feature)
  const avoidMusic=positiveWishes.includes('quiet') || wishes.some(wish=>wish.feature==='live_music' && !wish.expected)
  const reviewFeatures=avoidMusic ? [...positiveWishes,'quiet'] : positiveWishes
  const liveMusic=avoidMusic && facts.live_music===true
  const reviewIndices=negatives.flatMap(({text},index)=>{
    const key=culinaryWords(text)
    const music=avoidMusic && /(?:^|[^\p{L}\p{M}])(?:nhạc|ồn)(?=$|[^\p{L}\p{M}])/iu.test(text.normalize('NFC'))
    return music || reviewFeatures.some(feature=>reviewTopics[feature]?.test(key)) ? [index] : []
  })
  return liveMusic || reviewIndices.length ? {liveMusic,reviewIndices} : undefined
}

export function mergeCautions(documented: string[], generated: string[]) {
  const key = (text: string) => culinaryWords(text)
    .replace(/^(?:danh gia home reviews|avis home reviews) /,'')
  const covered = documented.map(key)
  // Match complete paraphrases only. Keep any new timing, frequency, attribution
  // or distinct observation, even when it is about the same general topic.
  const paraphrases: [RegExp,RegExp][] = [
    [/^(?:nha hang|quan|dia diem) co nhac song (?:nhung )?chua ro lich bieu dien$/,
      /\bco thong tin ve nhac song can xac nhan lich bieu dien\b/],
    [/^(?:musique en direct (?:signalee )?horaire (?:inconnu|a confirmer)|le restaurant propose de la musique en direct (?:mais )?les horaires sont inconnus)$/,
      /\bmusique en direct signalee sur la fiche horaire a confirmer\b/],
    [/^mot so khach phan anh cho lau hoac yeu cau chua duoc theo doi$/,
      /\bco nhung phan anh rieng biet ve cho lau va thieu theo doi yeu cau\b/],
    [/^mot khach thich khong gian nhung thay nhac chua hop voi bua an thu gian$/,
      /\bmot khach cho rang lua chon nhac chua phu hop khong gian thu gian du van thich khong gian\b/],
    [/^mot khach phan anh nhac qua lon$/,
      /\bmot khach cho rang am luong nhac qua lon\b/],
  ]
  const output = [...new Map(documented.map(text=>[key(text),text])).values()]
  for (const text of generated) {
    const parts = text.split(/\s*;\s*/).filter(Boolean)
    const remaining = parts.filter(part=>{
      const plain = key(part)
      return !covered.includes(plain)
        && !paraphrases.some(([summary,source])=>summary.test(plain) && covered.some(item=>source.test(item)))
    })
    if (!remaining.length) continue
    output.push(remaining.length===parts.length ? text : remaining.join('; ')
      .replace(/^\p{Ll}/u,letter=>letter.toUpperCase()))
    covered.push(...remaining.map(key))
  }
  return output
}
