import type { PreparedV12 } from './restaurant-light-v12.ts'

type Candidate = PreparedV12['candidates'][number]
const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

// Follow scheduledOpening's current-day and overnight conventions. An unknown
// schedule never yields a time, even if an incomplete weekly schedule exists.
export function structuredVisitHours(candidate: Candidate, instant: string) {
  if (candidate.input.opening !== 'scheduled_open' || !candidate.hoursTimezone) return
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: candidate.hoursTimezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(instant))
  const part = (type: string) => parts.find(value => value.type === type)?.value
  const day = days.indexOf(part('weekday') ?? '')
  const at = Number(part('hour')) * 60 + Number(part('minute'))
  const windows: [number, number][] = []
  for (const entry of candidate.card.hours) {
    if (entry.status !== 'parsed' || (entry.day !== day && entry.day !== (day + 6) % 7)) continue
    const offset = entry.day === day ? 0 : 1440
    for (const interval of entry.intervals) {
      const start = interval.start - offset
      const end = interval.end - offset
      if (start <= at && at < end) windows.push([start, end])
    }
  }
  return windows.length ? {at,windows} : undefined
}

const nonempty = <T>(list: T[]) => list.length ? list : undefined
const scoreKeys: Record<string, string> = { global:'g', quality:'q', service:'s', ambiance:'a' }
const groupFit: Record<string, string> = { documented:'d', too_small:'s', groups_reported:'r', unknown:'u' }

export const compactV12Legend = 'Candidate keys: i ID, g group (m main or a alternative), n name, t venue type, c categories, s specialties, m menu, q culinary match (d documented, h name hint, u not documented), sc HOME Reviews scores /6 (g global, q quality, s service, a ambiance), km distance, o scheduled status (o open, u unknown), w scheduled interval(s) containing the visit, in minutes relative to local midnight at the venue (negative start or end >1440 means overnight), cap capacity, gf group fit (d documented, s too small, r groups reported, u unknown), f verified features, rf review-reported features, y matched wishes, u unknown wishes, x unmet wishes, r report. Numeric entries in c, s or m refer to zero-based entries in d. Features f and rf have y true, n false, x conflicting, all indexing fd from zero. Report keys: at analysis date, fr freshness, p positive and n negative observations. Each observation is [category,text,review_count]. A null count is unknown. Treat absent fields as unavailable; an absent wishes list is empty.'

export function compactProviderInput(p: PreparedV12) {
  const counts = new Map<string, number>()
  for (const candidate of p.candidates) {
    const { categories, menu, specialties } = candidate.input
    for (const name of [...categories, ...menu, ...specialties]) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const dictionary = [...counts].filter(([name, count]) => count > 1 && name.length > 4).map(([name]) => name)
  const codes = new Map(dictionary.map((name, index) => [name, index]))
  const names = (values: string[]) => nonempty(values.map(name => codes.get(name) ?? name))
  const featureNames = [...new Set(p.candidates.flatMap(({input})=>
    [...Object.keys(input.attributes),...Object.keys(input.reported_features)]))].sort()
  const featureCodes = new Map(featureNames.map((name,index)=>[name,index]))
  const features = (source: Record<string, boolean | 'conflicted'>) => {
    const bits = {y:[] as number[],n:[] as number[],x:[] as number[]}
    for (const [name,value] of Object.entries(source)) bits[value===true?'y':value===false?'n':'x'].push(featureCodes.get(name)!)
    if (!bits.y.length && !bits.n.length && !bits.x.length) return
    return {y:nonempty(bits.y),n:nonempty(bits.n),x:nonempty(bits.x)}
  }
  const { candidates: _fullCandidates, ...context } = p.input
  const legend = compactV12Legend
    + (p.candidates.some(c=>c.input.review_rating) ? ' rv HOME Reviews retained review rating [average out of 5, count].' : '')
    + (p.candidates.some(c=>c.input.wish_cautions) ? ' wc marks wish-related cautions. l means the venue lists live music. n gives zero-based positions in r.n.' : '')
    + (p.candidates.some(c=>c.preferredDishes.length) ? ' dm gives the one-based positions in this candidate’s m list of dishes that match the wish or document its link as an alternative.' : '')
    + (p.criteria.length ? ' cf lists criteria as [feature, desired boolean, strength]. ce follows cf order and lists [state, schedule_unknown, evidence]. Evidence is [source (g listing, p or n review section), true/false/conflicted, listing date or zero-based review index]. Review dates are r.at.' : '')
  return { ...context, keys: legend, d: nonempty(dictionary), fd:nonempty(featureNames),
    ...(p.criteria.length ? {cf:p.criteria.map(c=>[c.feature,c.expected,c.strength])} : {}), candidates: p.candidates.map(candidate => {
    const input = candidate.input
    const report = input.report
    const scores = input.scores && Object.fromEntries(Object.entries(input.scores).map(([name, score]) => {
      const number = typeof score === 'number' || (typeof score === 'string' && /^\d+(?:\.\d+)?$/.test(score)) ? Number(score) : null
      return [scoreKeys[name] ?? name, number===null ? score : Number(number.toFixed(2))]
    }))
    return {
      i: candidate.id, g: candidate.group === 'main' ? 'm' : 'a', n: input.name, t: input.type,
      c: names(input.categories), s: names(input.specialties), m: names(input.menu),
      dm: nonempty(candidate.preferredDishes),
      q: input.culinary_match === 'documented' ? 'd' : input.culinary_match === 'name_hint' ? 'h' : 'u',
      sc: scores, rv: input.review_rating && [input.review_rating.average, input.review_rating.review_count],
      km: input.distance_km, o: input.opening === 'scheduled_open' ? 'o' : 'u',
      w: structuredVisitHours(candidate, p.visit.instant)?.windows, cap: input.capacity, gf: groupFit[input.group_fit],
      f: features(input.attributes), rf: features(input.reported_features), y: nonempty(input.matched_wishes),
      u: nonempty(input.unknown_wishes), x: nonempty(input.unmet_wishes),
      r: report && { at: report.analyzed_at, fr: report.freshness,
        p: nonempty(report.positive.map(({category,text,reviews}) => [category,text,reviews])),
        n: nonempty(report.negative.map(({category,text,reviews}) => [category,text,reviews])) },
      wc: input.wish_cautions && {l:input.wish_cautions.liveMusic || undefined,n:nonempty(input.wish_cautions.reviewIndices)},
      ce: candidate.criteriaEvidence.length ? candidate.criteriaEvidence.map(c=>[
        c.state,c.scheduled,c.evidence.filter(proof=>proof.usable && proof.value!=='unknown').map(proof=>proof.reference
          ? [proof.reference[0]==='positive'?'p':'n',proof.value,proof.reference[1]]
          : ['g',proof.value,proof.date]),
      ]) : undefined,
    }
  }) }
}
