import { PLACE_FEATURES, placeKey } from './google-place-taxonomy.ts'
import { privateContactText, privateReportText } from './recommendation-report-facts.ts'
import { featureScopeApplies, reportFeatureSignals, type FeatureScope } from './report-feature-evidence.ts'

export const lightV12ECache = 'menu-v14-e-1'
export const REPORT_MAX_AGE_DAYS_E = 90

const additions: Record<string, string[]> = {
  cozy:['ambiance chaleureuse','chaleureuse','ambiance cosy','ấm áp','không gian ấm cúng'],
  quiet:['tranquille','paisible','calm','peaceful'],
  romantic:['romantique'],
  sea_view:['view biển','vue mer','vue sur la mer','sea view','ocean view','nhìn ra biển','hướng biển'],
  private_room:['phòng riêng','phòng ăn riêng','private room'],
  air_conditioning:['máy lạnh','climatisé','climatisée','air conditioned'],
  outdoor_seating:['ngoài trời','extérieur','outdoor dining'],
  rooftop:['sân thượng','rooftop','terrasse sur le toit'],
  family_friendly:['gia đình','phù hợp gia đình','phù hợp với gia đình','en famille','repas familial','familial','familiale','aux familles'],
  live_music:['musique live','musique en direct','biểu diễn nhạc sống'],
  fast_service:['service rapide','phục vụ nhanh','sans attente excessive','không phải chờ món lâu'],
}
const useBase = Object.keys(PLACE_FEATURES).filter(key=>![
  'vegetarian_options','vegan_options','breakfast','brunch','lunch','dinner','groups','upscale',
].includes(key))
const aliases = new Map<string,string>()
const normalize = (text:string) => placeKey(text.replace(/[’']/gu,' '))
const labelFor = (feature:string,locale:'vi'|'fr') =>
  (feature === 'quiet' ? (locale==='fr'?'Calme':'Yên tĩnh')
    : feature === 'outdoor_seating' ? (locale==='fr'?'Terrasse ou extérieur':'Chỗ ngồi ngoài trời')
    : PLACE_FEATURES[feature]?.[locale]) ?? (feature==='sea_view' ? (locale==='vi'?'View biển':'Vue mer')
    : locale==='vi'?'Phục vụ nhanh':'Service rapide')
for (const key of [...new Set([...useBase,...Object.keys(additions)])]) {
  const definition = PLACE_FEATURES[key]
  for (const name of [...(definition?.aliases ?? []), definition?.fr, definition?.vi, ...(additions[key] ?? [])]) {
    if (name) aliases.set(normalize(name),key)
  }
}
const escape = (text:string) => text.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&')
const featurePattern = new RegExp('\\b(?:'+[...aliases.keys()].sort((a,b)=>b.length-a.length).map(escape).join('|')+')\\b','g')
const obligatory = /\b(?:bat buoc|nhat dinh|phai|obligatoire(?:ment)?|exigee?s?|imperati[fv]e?|uniquement|seulement|doit|must|only)\b/
const optional = /\b(?:neu (?:co the|duoc)|uu tien|khong bat buoc|si possible|de preference|facultati[fv]e?|idealement|preferably|if possible)\b/
const indifferent = /\b(?:khong can|khong nhat thiet|pas besoin(?: de)?|pas necessairement|peu importe|indifferent|no need for)\b/
const negated = /\b(?:khong (?:muon|co|thich|duoc co)|khong|sans|pas|eviter|tranh|without|no)\b/
const subject = /\b(?:nhan vien|personnel|accueil|equipe|staff|serveu\w*|service|chu quan|chu nha|proprietaire)\b/
const vicinity = /\b(?:voisin\w*|a proximite|a cote|lan can|ben canh|nearby|next door|plage (?:est|de)|bai bien)\b/
const cozyRoom = /\b(?:gian|khi|noi that|trang tri|anh sang|quan|nha hang|ambiance|atmosphere|cadre|decor|salle|restaurant|room|interior|lighting)\b/

export type CriterionE = {feature:string;expected:boolean;strength:'required'|'preferred'|'optional'}

/** Analyze the immediate scope of each controlled alias, independently of culinary exclusions. */
export function criteriaE(wish:string) {
  const criteria:CriterionE[] = []
  const recognized = new Set<string>()
  const text = normalize(wish).replace(/\bkhong (gian|khi)\b/g,'$1')
  for (const clause of text.split(/[;,.!?\n]+|\b(?:mais|nhung|but|tuy nhien)\b/)) {
    const matches = [...clause.matchAll(featurePattern)]
    let required = false, preference = false, relaxed = false, excluded = false
    for (const [index,match] of matches.entries()) {
      const previous = matches[index-1]
      const before = clause.slice(previous ? previous.index+previous[0].length : 0,match.index)
      const local = previous ? before.split(/\b(?:va|et|and)\b/u).at(-1)! : before
      const next = matches[index+1]
      const after = clause.slice(match.index+match[0].length,next?.index)
        .split(/\b(?:va|et|and|avec|kem|sans|khong (?:muon|can|co)|phai|doit)\b/u)[0]
      const key = aliases.get(match[0])!
      if (key==='cozy' && subject.test(before) && !cozyRoom.test(before.replace(/\b(?:nha hang|restaurant|quan)\b/g,''))) continue
      recognized.add(key)
      const beforeOptional = optional.test(local)
      const beforeRequired = !beforeOptional && obligatory.test(local)
      const beforeRelaxed = indifferent.test(local)
      const beforeNegated = !beforeRelaxed && negated.test(local.replace(/\bkhong bat buoc\b/gu,' '))
      if (!previous || beforeOptional || beforeRequired || beforeRelaxed || beforeNegated || /\b(?:avec|co|kem)\b/u.test(local)) {
        required = beforeRequired
        preference = beforeOptional
        relaxed = beforeRelaxed
        excluded = beforeNegated
      } else if (/\b(?:et|va|and)\b/u.test(before)) {
        relaxed = false
        excluded = false
      }
      if (relaxed || indifferent.test(after)) continue
      const soft = optional.test(after) || preference && !obligatory.test(after)
      const expected = !excluded
      criteria.push({feature:key,expected,strength:soft?'optional':required || obligatory.test(after)?'required':'preferred'})
    }
  }
  const priority = {optional:0,preferred:1,required:2}
  const unique = new Map<string,CriterionE>()
  for (const criterion of criteria) {
    const key = criterion.feature+':'+criterion.expected
    const older = unique.get(key)
    if (!older || priority[criterion.strength]>priority[older.strength]) unique.set(key,criterion)
  }
  const values = [...unique.values()].filter(criterion=>criterion.strength!=='optional'
    || ![...unique.values()].some(other=>other.feature===criterion.feature && other.expected!==criterion.expected && other.strength!=='optional'))
  return {values,recognized,conflicting:values.some(a=>a.strength!=='optional'
    && values.some(b=>b.feature===a.feature && a.expected!==b.expected && b.strength!=='optional'))}
}

type Note = {category:string;text:string;reviews:number|null}
export type VenueCriterionSourceE = {
  flags: Record<string,boolean|'conflicted'>
  declared?: Record<string,{value?:unknown;observed_at?:unknown;status?:unknown}|boolean>
  reportFlags?: Record<string,boolean|'conflicted'>
  reportGoogleDate?: unknown
  report?: {date:string;freshness:string}
  notes?: {positive:Note[];negative:Note[]} | null
}
type ProofE = {
  source:'google_maps'|'home_reviews'
  value:boolean|'conflicted'|'unknown'
  date:string|null
  detail?:string
  reference?:[section:'positive'|'negative',index:number]
  scope?:FeatureScope
  freshness?:string
}
export type AssessmentE = {feature:string;expected:boolean;strength:CriterionE['strength'];
  state:'confirmed'|'unknown'|'contradicted'|'conflicted';scheduled:boolean;
  evidence:(ProofE & {usable:boolean})[]}
const date = (value:unknown) => typeof value==='string' && Number.isFinite(Date.parse(value)) ? value : null

const opposites: Record<string,string[]> = {
  cozy:['lanh leo','froid','froide','impersonnel','impersonnelle','cold atmosphere'],
  quiet:['noisy','noise','loud music','bruyant','bruyante','bruit','musique forte','musique est forte','tieng on','on ao',
    'nhac to','nhac on','am nhac lon','pha vo su yen tinh','pha vo yen tinh','lam mat su yen tinh','lam mat yen tinh',
    'trouble le calme','rompt le calme','disrupts the quiet','breaks the quiet'],
  air_conditioning:['nong buc','oi buc','chaleur etouffante'],
  fast_service:['slow service','long wait','service lent','attente longue','cho mon lau','cho lau','phuc vu cham'],
}
const reportAliases = new Map<string,string[]>()
for (const [name,key] of aliases) {
  if (!['familial','familiale','gia dinh','en famille','exterieur','groupe','groupes','aux familles','huong bien','sans attente excessive','khong phai cho mon lau'].includes(name)) {
    reportAliases.set(key,[...(reportAliases.get(key) ?? []),name])
  }
}

function reportWording(text:string,feature:string) {
  if (feature!=='cozy') return text
  return text.split('\n').map(line=>normalize(line).replace(/\bkhong khi\b/gu,'ambiance')
    // A listed adjective can share the room subject only within the same short enumeration.
    .replace(/\b((?:khong gian|ambiance|cadre|salle|decor|room) (?:yen tinh|sach se|sang trong|calme|soigne|quiet|clean))\s*(,\s*| (?:va|et|and) )(?=(?:am cung|am ap|chaleureu(?:x|se)|co[sz]y)\b)/gu,
      '$1$2ambiance ')).join('\n')
}

/** Pure projection from the already-authorized, validated Light sheet and saved flags. */
export function compileCriterionProofsE(source:VenueCriterionSourceE, features:Iterable<string> = reportAliases.keys()) {
  const index = new Map<string,ProofE[]>()
  for (const feature of features) {
    const raw = source.declared?.[feature]
    const rawFlag = typeof raw==='boolean' ? raw : raw?.status==='conflicted' ? 'conflicted' : raw?.value
    const explicitlyDeclared = typeof rawFlag==='boolean' || rawFlag==='conflicted'
    const flag = explicitlyDeclared ? rawFlag : source.flags[feature]
    const evidence:ProofE[] = []
    const reportFlag = source.reportFlags?.[feature]
    const recorded = typeof raw==='object' ? date(raw.observed_at) : null
    const reportGoogleDate = date(source.reportGoogleDate)
    if (typeof flag==='boolean' || flag==='conflicted') {
      evidence.push({source:'google_maps',value:flag,date:recorded ?? (reportFlag===flag ? reportGoogleDate : null)})
      if (explicitlyDeclared && reportFlag!==undefined && reportFlag!==flag) {
        evidence.push({source:'google_maps',value:reportFlag,date:reportGoogleDate})
      }
    }
    if (source.report && source.notes) {
      const positive = reportAliases.get(feature) ?? []
      const accepts = (clause:string, before:string) => {
        if (vicinity.test(clause)) return false
        if (feature==='cozy') return cozyRoom.test(clause) && !subject.test(before)
        if (feature==='quiet' && /\b(?:pha vo|lam mat|trouble|rompt|disrupts|breaks)(?: su| le| the)?\s*$/u.test(before)) return false
        if (feature==='outdoor_seating' && /\b(?:nhac|am nhac|musique|music)\s*$/u.test(before)) return false
        return feature!=='romantic' || !subject.test(before)
      }
      const report = source.report
      for (const section of ['positive','negative'] as const) for (const [i,note] of source.notes[section].entries()) {
        if (['cozy','romantic','quiet','sea_view','outdoor_seating','rooftop','family_friendly','live_music'].includes(feature)
            && note.category!=='ambiance') continue
        if (note.category==='price') continue
        const signals = reportFeatureSignals(reportWording(note.text,feature),feature,{}, {positive,opposite:opposites[feature],accepts})
        const seen = new Set<string>()
        for (const signal of signals) {
          const signature = JSON.stringify([signal.polarity,signal.scope])
          if (seen.has(signature)) continue
          seen.add(signature)
          evidence.push({source:'home_reviews',value:signal.polarity==='unknown'?'unknown':signal.polarity==='positive',
            date:date(report.date),freshness:report.freshness,scope:signal.scope,detail:note.text,reference:[section,i]})
        }
      }
    }
    if (evidence.length) index.set(feature,evidence)
  }
  return index
}

export function assessCriteriaE(criteria:CriterionE[],index:ReturnType<typeof compileCriterionProofsE>,instant:string, analyzedAt=instant):AssessmentE[] {
  return criteria.map(criterion=>{
    // A venue's live music flag documents the offering. It does not document an event on this visit.
    const scheduled = criterion.feature==='live_music' && criterion.expected
    const evidence = (index.get(criterion.feature) ?? []).map(proof=>{
      const age = Date.parse(instant)-Date.parse(proof.date ?? '')
      const usable = (proof.date===null || Date.parse(proof.date)<=Date.parse(analyzedAt)) && (proof.source==='google_maps'
        || (age>=0 && age<=REPORT_MAX_AGE_DAYS_E*86_400_000
          && featureScopeApplies(proof.scope!,{instant,timezone:'Asia/Ho_Chi_Minh'})===true))
      return {...proof,usable}
    })
    const current = evidence.filter(proof=>proof.usable).map(proof=>proof.value)
    const supports = current.includes(criterion.expected), contradicts = current.includes(!criterion.expected)
    const state = current.includes('conflicted') || supports && contradicts ? 'conflicted'
      : contradicts ? 'contradicted' : !supports || scheduled && criterion.strength==='required' ? 'unknown' : 'confirmed'
    return {...criterion,state,scheduled,evidence}
  })
}

export const criterionLabelE = (criterion:CriterionE,locale:'vi'|'fr') => {
  const label = labelFor(criterion.feature,locale)
  return criterion.expected ? label : (locale==='fr'?'Sans ':'Không có ')+label.toLocaleLowerCase(locale)
}

/** Only the selected venue's exact public title is exempt from person-name
 * heuristics. Contact/control redaction runs over the entire original string. */
export function venueReasonE(text:string,official:string,sanitize:(s:string)=>string) {
  const title = privateContactText(official.trim())
  const safe = privateContactText(text).normalize('NFC')
  if (title.length<8 || !title.includes(' ') || /\[contact redacted\]/u.test(title)) return sanitize(safe)
  const legacy = privateReportText(title).text
  const legacyStem = legacy.replace(/\[person redacted\]/gu,'').trim()
  const titles = legacy!==title && legacyStem.length>=8 ? [title,legacy] : [title]
  const pattern = new RegExp('(?<![\\p{L}\\p{N}\\p{M}])(?:'+titles.map(t=>escape(t.normalize('NFC'))).join('|')+')(?![\\p{L}\\p{N}\\p{M}])','giu')
  let end = 0, output = ''
  for (const hit of safe.matchAll(pattern)) {
    output += privateReportText(safe.slice(end,hit.index),true).text+title
    end = hit.index+hit[0].length
  }
  return end ? (output+privateReportText(safe.slice(end),true).text).trim() : sanitize(safe)
}

export function liveMusicNoteE(locale:'vi'|'fr',expected:boolean) {
  if (!expected) return locale==='fr' ? 'Les informations disponibles indiquent une absence de musique en direct.'
    : 'Thông tin hiện có cho biết địa điểm không có nhạc sống.'
  return locale==='fr' ? 'Musique en direct signalée. Horaire de représentation à confirmer.'
    : 'Địa điểm có thông tin về nhạc sống. Cần xác nhận lịch biểu diễn.'
}

export function withoutLiveMusicClaimE(text:string) {
  return text.split(/(?<=[.!?])\s+|[;,]\s+|\n+/u)
    .filter(part=>!/\b(?:live music|musique (?:en direct|live)|concerts?|nhac song|bieu dien)\b/u.test(normalize(part)))
    .join(' ').trim()
}
