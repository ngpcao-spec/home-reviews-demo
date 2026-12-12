import { structuredVisitHours } from './restaurant-light-v12-compact.ts'
import { mentionsOtherCrustaceanD } from './restaurant-light-v12-d.ts'
import { criteriaE, criterionLabelE } from './restaurant-light-v12-e.ts'
import type { PreparedV12 } from './restaurant-light-v12.ts'
import { culinaryKey, culinaryWords } from './restaurant-light-v12-v14-menu.ts'

type Candidate = PreparedV12['candidates'][number]
type Locale = PreparedV12['search']['locale']
const freshness = (text:string) => /(?:^| )(?:tươi|tuoi|fresh(?:ness)?|frais(?:es)?|fra[iî]che(?:s|ur)?)(?: |$)/u.test(culinaryKey(text))
const openingClaim = (text:string) => /(?:^| )(?:mở cửa|mo cua|đang mở|dang mo|open(?:s|ed|ing)?|ouvert(?:e|es|s)?|ouvre|ouverture)(?: |$)/u.test(culinaryKey(text))

function attributedFreshness(points:NonNullable<Candidate['input']['report']>['positive'],locale:Locale) {
  // Quote the published observation, without extrapolating a review count or today's condition.
  const observation = points.filter(point=>point.category==='quality').flatMap(point=>point.text.split(/(?<=[.!?])\s+/u))
    .find(sentence=>sentence.length<=280 && freshness(sentence))
  if (!observation) return null
  return locale==='fr' ? `Dans les avis analysés par HOME Reviews, on lit « ${observation} »`
    : `Trong các đánh giá đã được HOME Reviews phân tích có ghi: “${observation}”`
}

function openingDescription(candidate:Candidate,p:PreparedV12) {
  const time=p.visit.display.slice(11)
  const visit=structuredVisitHours(candidate,p.visit.instant)
  const fr=p.search.locale==='fr'
  if (!visit) return fr ? `Horaires à vérifier pour ${time}.` : `Cần xác nhận giờ mở cửa vào lúc ${time}.`
  if (visit.windows.every(([start])=>start===visit.at)) return fr ? `Ouvre à ${time} selon les horaires publiés.`
    : `Theo lịch đã công bố, quán bắt đầu mở cửa lúc ${time}.`
  return fr ? `Ouvert à ${time} selon les horaires publiés.` : `Theo lịch đã công bố, quán đang mở vào lúc ${time}.`
}

function publicOpening(candidate:Candidate,p:PreparedV12) {
  const fr = p.search.locale==='fr'
  const visit = structuredVisitHours(candidate,p.visit.instant)
  if (!visit) return fr?'Horaires à confirmer.':'Cần xác nhận giờ mở cửa.'
  const hour = Math.floor(visit.at/60), minutes = visit.at%60
  const minuteText = String(minutes).padStart(2,'0')
  const startsNow = visit.windows.every(([start])=>start===visit.at)
  return fr ? `${startsNow?'Ouvre':'Ouvert'} à ${hour} h${minutes?' '+minuteText:''} selon les horaires publiés.`
    : `${startsNow?'Bắt đầu mở':'Đang mở'} cửa lúc ${String(hour).padStart(2,'0')}:${minuteText} theo lịch.`
}

/** For public cards, present server-managed facts separately from the free text.
 * Generate provenance from the evidence selected here, never from the model's attribution. */
export function publicOutingJustification(p:PreparedV12,candidate:Candidate,reason?:string) {
  const fr = p.search.locale==='fr'
  const manageFreshness = p.dIntent?.kind==='specialist' && p.dIntent.family==='seafood' && freshness(p.search.wish)
  const names = {google_maps:'Google Maps',home_reviews:'HOME Reviews'}
  const managedFeatures = new Set(candidate.criteriaEvidence.map(criterion=>criterion.feature))
  const claims = reason ? criteriaE(reason) : null
  const additional = claims?.values.filter(criterion=>!managedFeatures.has(criterion.feature)) ?? []
  for (const feature of claims?.recognized ?? []) managedFeatures.add(feature)
  const assessments = additional.length ? [...candidate.criteriaEvidence,...(candidate.assessPresentationCriteria?.(additional) ?? [])]
    : candidate.criteriaEvidence
  const criterionFacts = assessments.flatMap(criterion=>{
    if (criterion.state!=='confirmed') return []
    const supports = criterion.evidence.filter(proof=>proof.usable && proof.value===criterion.expected)
    if (!supports.length) return []
    const sources = [...new Set(supports.map(proof=>names[proof.source]).filter(Boolean))]
    const label = criterionLabelE(criterion,p.search.locale)
    const fact = sources.length?`${label} (${sources.join(', ')}).`:`${label}.`
    return criterion.scheduled ? [fact,fr?'Horaire de représentation à confirmer.':'Cần xác nhận lịch biểu diễn.'] : [fact]
  })
  const past = manageFreshness ? attributedFreshness(candidate.input.report?.positive??[],p.search.locale) : null
  const facts = [publicOpening(candidate,p),...new Set(criterionFacts)]
  if (past) facts.push(past)
  if (manageFreshness) facts.push(fr?'Fraîcheur à confirmer.':'Cần xác nhận độ tươi.')

  const managedClaim = (text:string) => {
    const key = culinaryWords(text)
    const hours = /\b(?:mo cua|dong cua|gio hoat dong|gio phuc vu|gio mo|khung gio|dang mo|mo luc|mo tu|horaires?|ouverture|ouvre|est ouvert|ferme a|opening hours|open at|opens at|closed at)\b/u.test(key)
      || /\b(?:phuc vu|mo|ouvert|open|scheduled)\b.*\b(?:luc|vao|a|at|theo lich) \d{1,2}\b/u.test(key)
    return hours || manageFreshness && freshness(text)
      || managedFeatures.size>0 && [...criteriaE(text).recognized].some(feature=>managedFeatures.has(feature))
  }
  const clean = (text:string) => {
    if (!managedClaim(text)) return text.trim()
    return text.split(/(?<=[.!?])\s+|[;\n]+\s*|,\s+(?=(?:còn|và|theo lịch|selon|et selon|mở|ouvre)\s)|\s+(?=(?:và mở|et ouvre)\s)/iu)
      .filter(part=>!managedClaim(part))
      .map(part=>part.trim().replace(/^(?:còn|và|et)\s+/iu,'')).filter(Boolean)
      .map(part=>part[0].toLocaleUpperCase(p.search.locale)+part.slice(1)+(/[.!?][”»]?$/u.test(part)?'':'.'))
      .join(' ')
  }
  return {clean,facts,manageFreshness}
}

export function outingNarrativeD(p:PreparedV12,candidate:Candidate,reason:string|null,cautions:string[],dishes:string[]) {
  const locale=p.search.locale
  const specificShrimp=p.dIntent?.kind==='dish' && p.dIntent.recipe==='grilled_prawn'
  const otherSpecies = (text:string) => specificShrimp && mentionsOtherCrustaceanD(text)
  const clauses = (text:string) => text.split(/(?<=[.!?])\s+|[;,]\s+|\n+/u).map(part=>part.trim()).filter(Boolean)
  const complete = (text:string) => {
    const sentence=text[0].toLocaleUpperCase(locale)+text.slice(1)
    return /[.!?]$/u.test(sentence) ? sentence : sentence+'.'
  }
  const freshReason=Boolean(reason && freshness(reason))
  const freshCaution=cautions.some(freshness)
  const updatedCautions=freshCaution ? [
    ...cautions.flatMap(caution=>freshness(caution)?clauses(caution).filter(part=>!freshness(part)): [caution]),
    ...[attributedFreshness(candidate.input.report?.negative??[],locale)].flatMap(point=>point?[point]:[]),
  ] : cautions
  const caution = freshReason || freshCaution ? (locale==='fr' ? 'La fraîcheur au moment du repas reste à confirmer.'
    : 'Chưa xác nhận độ tươi tại thời điểm dùng bữa.') : null
  if (!reason || !(freshReason || openingClaim(reason) || otherSpecies(reason))) return {reason,cautions:updatedCautions,caution}

  const text = clauses(reason).filter(part=>!freshness(part) && !openingClaim(part) && !otherSpecies(part)).map(complete)
  if (freshReason) {
    const attributed=attributedFreshness(candidate.input.report?.positive??[],locale)
    if (attributed) text.push(attributed)
    else if (!text.length && p.dIntent?.kind==='specialist' && p.dIntent.family==='seafood') {
      text.push(locale==='fr' ? 'Établissement identifié comme spécialiste des fruits de mer.'
        : 'Quán được xác định là chuyên về hải sản.')
    }
  }
  if (openingClaim(reason)) text.push(openingDescription(candidate,p))
  if (otherSpecies(reason) && dishes.length) {
    text.push(locale==='fr' ? `Le menu indique ${dishes.join(', ')}.` : `Thực đơn có ${dishes.join(', ')}.`)
  }
  return {reason:text.join(' ') || null,cautions:updatedCautions,caution}
}

export function outingUnknownD(unknown:string[],dishes:string[],freshnessCaution:string|null) {
  const mask = /\[(?:person|contact) redacted\]/iu
  const clearLabels=dishes.length>0 && dishes.every(dish=>!mask.test(dish))
  const maskedLabel = (text:string) => {
    const key=culinaryKey(text)
    return /(?:^| )(?:tên|nhãn|libellés?|intitulés?|labels?|names?)(?: |$)/u.test(key)
      && /(?:^| )(?:bị ẩn|masqué(?:e|es|s)?|redacted|obscured)(?: |$)/u.test(key)
  }
  const remaining=unknown.flatMap(note=>{
    if (!(clearLabels && maskedLabel(note)) && !(freshnessCaution && freshness(note))) return [note]
    return note.split(/;\s*|(?<=[.!?])\s+/u).filter(part=>
      !(clearLabels && maskedLabel(part)) && !(freshnessCaution && freshness(part)))
  })
  return freshnessCaution ? [...remaining,freshnessCaution] : remaining
}
