import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useApp } from '../app/AppContext'
import { PageHeader } from '../components/ui/PageHeader'
import { useI18n } from '../i18n'
import { adminMessages } from '../i18n/home-reviews-admin'
import {
  adminKey, adminPageSize, dateInVietnam, readAdminSnapshot, readDishReport, runMenuAction, useHomeReviewsAdmin,
  type AdminJob, type AdminOverview, type AdminPage, type AdminTab, type AdminVenue, type Counts, type DishFilters, type MenuAction,
} from '../lib/home-reviews-admin'
import './home-reviews-admin.css'

const tabs = ['overview', 'restaurants', 'jobs', 'dishes'] as const
type Messages = (typeof adminMessages)[keyof typeof adminMessages]
const text = (m: Messages, key: string | null) => key ? (m[key as keyof Messages] ?? key) : m.noValue
const dishSource = (m: Messages, source: string | null) => source === 'menu' ? m.menuSource : text(m, source)
const dateLabel = (locale: string, value: string, time = false) => new Intl.DateTimeFormat(locale, {
  dateStyle: 'medium', ...(time ? { timeStyle: 'short' } : {}), timeZone: 'Asia/Ho_Chi_Minh',
}).format(new Date(value))
const money = (locale: string, amount: number | null, fallback: string) => amount === null ? fallback
  : new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 6 }).format(amount)
const percentage = (locale: string, counts: Counts) => counts.offered
  ? new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(counts.selected / counts.offered) : '—'

function Pagination({ m, offset, total, update }: { m: Messages; offset: number; total: number; update: (n: number) => void }) {
  if (total <= adminPageSize && offset === 0) return null
  return <div className="admin-pagination">
    <button type="button" className="secondary-button" disabled={!offset} onClick={() => update(offset - adminPageSize)}>{m.previous}</button>
    <span>{Math.min(offset + 1, total)}–{Math.min(offset + adminPageSize, total)} / {total}</span>
    <button type="button" className="secondary-button" disabled={offset + adminPageSize >= total}
      onClick={() => update(offset + adminPageSize)}>{m.next}</button>
  </div>
}

function Totals({ counts }: { counts: ReadonlyArray<readonly [string, number | string]> }) {
  return <dl className="admin-totals">
    {counts.map(([label, value]) => <div className="card" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>
}

function Operations({ userId, tab, m, locale }: {
  userId: string; tab: Exclude<AdminTab, 'dishes'>; m: Messages; locale: string;
}) {
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [missing, setMissing] = useState(false)
  const [offset, setOffset] = useState(0)
  const collectionRequests = useRef(new Map<string, string>())
  const cache = useQueryClient()
  const snapshot = useQuery({
    queryKey: [adminKey, 'snapshot', userId, tab, search, offset, missing],
    queryFn: ({ signal }) => readAdminSnapshot<AdminOverview | AdminPage<AdminVenue | AdminJob>>(tab, search, offset, missing, signal),
    refetchInterval: tab === 'jobs' ? 20_000 : false,
    retry: false,
  })
  const command = useMutation({
    mutationFn: ({ venue, action, reference }: { venue: string; action: MenuAction; reference: string }) => runMenuAction(venue, action, reference),
    onSuccess: (_, { venue, action }) => { if (action === 'collect_menu') collectionRequests.current.delete(venue) },
    onSettled: () => cache.invalidateQueries({ queryKey: [adminKey, 'snapshot', userId] }),
  })
  const execute = (venue: string, action: MenuAction, reference = '') => {
    if (command.isPending || !window.confirm({
      collect_menu: m.confirmCollect, cancel_collection: m.confirmCancel, prepare_classification: m.confirmPrepare,
    }[action])) return
    if (action === 'collect_menu') {
      // Keep the same reservation if an acknowledgement is lost.
      reference = collectionRequests.current.get(venue) ?? crypto.randomUUID()
      collectionRequests.current.set(venue, reference)
    }
    command.mutate({ venue, action, reference })
  }
  const result = snapshot.data
  const overview = tab === 'overview' ? result as AdminOverview | undefined : undefined
  const rows = (tab === 'restaurants' || tab === 'jobs') ? result as AdminPage<AdminVenue | AdminJob> | undefined : undefined
  return <>
    <div className="admin-controls">
      {tab !== 'overview' && <form onSubmit={e => { e.preventDefault(); setSearch(draft.trim()); setOffset(0) }}>
        <label>{m.search}<input value={draft} maxLength={160} onChange={e => setDraft(e.target.value)} /></label>
        <button type="submit" className="secondary-button">{m.filter}</button>
        {search && <button type="button" className="secondary-button" onClick={() => {
          setDraft(''); setSearch(''); setOffset(0)
        }}>{m.clear}</button>}
      </form>}
      {tab === 'restaurants' && <label className="admin-check"><input type="checkbox" checked={missing}
        onChange={e => { setMissing(e.target.checked); setOffset(0) }} /> {m.onlyMissing}</label>}
      <button type="button" className="secondary-button" disabled={snapshot.isFetching} onClick={() => void snapshot.refetch()}>{m.refresh}</button>
    </div>
    {command.data && <p role="status">{text(m, command.data)}</p>}
    {command.isError && <p role="alert">{m.actionError}</p>}
    {snapshot.isPending && <p role="status">{m.load}</p>}
    {snapshot.isError && <p role="alert">{snapshot.error.message === '42501' ? m.denied : m.unavailable}</p>}
    {!snapshot.isError && overview && <>
      <Totals counts={[[m.active, overview.active], [m.missing, overview.missing], [m.queued, overview.queued],
        [m.running, overview.running], [m.uncertain, overview.uncertain], [m.failures, overview.failures]]} />
      <section className="card admin-block">
        <h2>{m.expenses}</h2>
        <p>{m.recorded} : <strong>{money(locale, overview.rainminerUsd, m.noValue)}</strong></p>
        <p>{overview.unpricedCollections} {m.unpriced}</p>
        <p>{overview.classificationsWithoutPrice} {m.unpricedClassifications}</p>
        <p>{overview.classificationsWithUsage} {m.usage}</p>
      </section>
    </>}
    {!snapshot.isError && rows && <>
      {!rows.rows.length && <p>{m.none}</p>}
      {tab === 'restaurants' && <div className="admin-venues">
        {(rows.rows as AdminVenue[]).map(venue => <article key={venue.id} className="card admin-block">
          <h2>{venue.name}</h2>
          {venue.address && <p className="admin-muted">{venue.address}</p>}
          <dl className="admin-facts">
            <div><dt>{m.rating}</dt><dd>{venue.total_reviews ? `${venue.rating} / 5 (${venue.total_reviews})` : m.noValue}</dd></div>
            <div><dt>{m.menuColumn}</dt><dd>{venue.menu_lines ? `${venue.menu_lines} ${m.lines}` : venue.menu_id ? m.emptyMenu : m.noMenu}
              {venue.menu_date && ` · ${dateLabel(locale, venue.menu_date)}`}</dd></div>
            <div><dt>{m.type}</dt><dd>{text(m, venue.restaurant_type)}</dd></div>
            <div><dt>{m.profile}</dt><dd>{text(m, venue.menu_profile)}</dd></div>
            <div><dt>{m.specialty}</dt><dd>{venue.specialty ?? m.noValue}{venue.specialty_source && ` · ${dishSource(m, venue.specialty_source)}`}</dd></div>
            <div><dt>{m.eligibility}</dt><dd>{m[venue.eligibility]}{venue.zone && ` · ${venue.zone}`}</dd></div>
            <div><dt>{m.classification}</dt><dd>{text(m, venue.classification_status)}{venue.contract && ` · ${venue.contract}`}
              {venue.classification_error && <small className="admin-code">{venue.classification_error}</small>}</dd></div>
          </dl>
          <div className="admin-actions">
            <button type="button" className="secondary-button" disabled={Boolean(venue.collection_block) || command.isPending}
              onClick={() => execute(venue.id, 'collect_menu')}>{m.collect}</button>
            {venue.has_details ? <Link className="admin-link" to={'/etablissements/' + venue.id}>{m.details}</Link>
              : <small>{m.restricted}</small>}
            {venue.menu_id && Boolean(venue.menu_lines) && <button type="button" className="secondary-button"
              disabled={!venue.classification_enabled || command.isPending || ['queued', 'running'].includes(venue.classification_status ?? '')}
              title={venue.classification_enabled ? undefined : m.classification_disabled}
              onClick={() => execute(venue.id, 'prepare_classification', venue.menu_id!)}>{m.prepare}</button>}
          </div>
          {venue.collection_block && <p className="admin-muted">{text(m, venue.collection_block)}</p>}
        </article>)}
      </div>}
      {tab === 'jobs' && <>
        <p className="admin-muted">{m.cancelNote}</p>
        {rows.rows.length > 0 && <div className="card admin-table" tabIndex={0} aria-label={m.jobs}><table>
          <thead><tr><th scope="col">{m.restaurant}</th><th scope="col">{m.type}</th><th scope="col">{m.status}</th>
            <th scope="col">{m.date}</th><th scope="col">{m.finished}</th><th scope="col">{m.actions}</th></tr></thead>
          <tbody>{(rows.rows as AdminJob[]).map(job => <tr key={job.kind + job.id}>
            <td>{job.name ?? m.noValue}</td><td>{m[job.kind]}{job.contract && <small className="admin-code">{job.contract}</small>}</td>
            <td>{job.error_code === 'MENU_CANCELLED_BY_ADMIN' ? m.cancelled : text(m, job.status)}
              {job.error_code && job.error_code !== 'MENU_CANCELLED_BY_ADMIN' && <small className="admin-code">{text(m, job.error_code)}</small>}
              {job.actual_cost_usd !== null && <small className="admin-code">{money(locale, job.actual_cost_usd, m.noValue)}</small>}</td>
            <td>{dateLabel(locale, job.created_at, true)}</td>
            <td>{job.finished_at ? dateLabel(locale, job.finished_at, true) : m.noValue}</td>
            <td>{job.can_cancel && job.establishment_id && <button type="button" className="secondary-button" disabled={command.isPending}
              onClick={() => execute(job.establishment_id!, 'cancel_collection', job.id)}>{m.cancel}</button>}</td>
          </tr>)}</tbody>
        </table></div>}
      </>}
      <Pagination m={m} offset={offset} total={rows.total} update={setOffset} />
    </>}
  </>
}

const initialDishFilters = (): DishFilters => ({
  from: dateInVietnam(new Date(Date.now() - 29 * 86_400_000)), to: dateInVietnam(), zone: null, venue: '', source: '', never: false,
})

function DishStatistics({ userId, m, locale }: { userId: string; m: Messages; locale: string }) {
  const [filters, setFilters] = useState(initialDishFilters)
  const [dates, setDates] = useState(() => ({ from: filters.from, to: filters.to }))
  const [dish, setDish] = useState<{ key: string; name: string } | null>(null)
  const [offset, setOffset] = useState(0)
  const [invalidDates, setInvalidDates] = useState(false)
  const report = useQuery({
    queryKey: [adminKey, 'dishes', userId, filters, dish?.key, offset],
    queryFn: ({ signal }) => readDishReport(filters, dish?.key ?? null, offset, signal),
    placeholderData: previous => previous,
    retry: false,
  })
  const change = (value: Partial<DishFilters>) => { setFilters(current => ({ ...current, ...value })); setOffset(0) }
  const result = report.data
  const title = dish ? `${dish.name} · ${m.restaurant}` : filters.never ? m.never : m.most
  return <>
    <p className="admin-muted">{m.statsIntro} {m.cohort}</p>
    <div className="admin-controls">
      <form onSubmit={e => {
        e.preventDefault()
        const span = (Date.parse(dates.to) - Date.parse(dates.from)) / 86_400_000
        setInvalidDates(!Number.isFinite(span) || span < 0 || span > 365)
        if (Number.isFinite(span) && span >= 0 && span <= 365) change(dates)
      }}>
        <label>{m.from}<input type="date" required value={dates.from} onChange={e => setDates({ ...dates, from: e.target.value })} /></label>
        <label>{m.to}<input type="date" required value={dates.to} onChange={e => setDates({ ...dates, to: e.target.value })} /></label>
        <button className="secondary-button" type="submit">{m.filter}</button>
      </form>
      <label>{m.zone}<select value={filters.zone === null ? '' : 'zone:' + filters.zone}
        onChange={e => change({ zone: e.target.value ? e.target.value.slice(5) : null })}>
        <option value="">{m.all}</option>
        {result?.zones.map(zone => <option key={zone} value={'zone:' + zone}>{zone || m.noZone}</option>)}
      </select></label>
      <label>{m.restaurant}<select value={filters.venue} onChange={e => change({ venue: e.target.value })}>
        <option value="">{m.all}</option>{result?.venues.map(venue => <option key={venue.id} value={venue.id}>{venue.name}</option>)}
      </select></label>
      <label>{m.source}<select value={filters.source} onChange={e => change({ source: e.target.value })}>
        <option value="">{m.all}</option>{(['menu', 'manual', 'restaurant_name'] as const).map(source =>
          <option key={source} value={source}>{dishSource(m, source)}</option>)}
      </select></label>
      <label className="admin-check"><input type="checkbox" checked={filters.never} onChange={e => change({ never: e.target.checked })} />
        {m.never}</label>
    </div>
    {invalidDates && <p role="alert">{m.invalidDates}</p>}
    {report.isError && <p role="alert">{report.error.message === '42501' ? m.denied : m.unavailable}
      {' '}<button type="button" className="secondary-button" onClick={() => void report.refetch()}>{m.refresh}</button></p>}
    {report.isFetching && <p role="status">{m.load}</p>}
    {!report.isFetching && !report.isError && result && (result.periodObserved && result.since ? <>
      <p className="admin-muted">{m.partial} {dateLabel(locale, result.since)}.</p>
      <Totals counts={[[m.offered, result.offered], [m.selected, result.selected],
        [m.confirmed, result.confirmed], [m.rate, percentage(locale, result)]]} />
      <div className="admin-controls">
        <h2>{title}</h2>
        {dish && <button className="secondary-button" type="button" onClick={() => { setDish(null); setOffset(0) }}>{m.backToDishes}</button>}
      </div>
      {result.rows.length ? <div className="card admin-table" tabIndex={0} aria-label={title}>
        <table><thead><tr><th scope="col">{dish ? m.restaurant : m.name}</th><th scope="col">{m.offered}</th>
          <th scope="col">{m.selected}</th><th scope="col">{m.confirmed}</th><th scope="col">{m.rate}</th></tr></thead>
          <tbody>{result.rows.map(row => <tr key={row.dish_key + ':' + (row.venue_id ?? '')}>
            <th scope="row">{dish ? row.venue_name : <button className="admin-link" type="button" title={m.byRestaurant}
              onClick={() => { setDish({ key: row.dish_key, name: row.name }); setOffset(0) }}>{row.name}</button>}</th>
            <td>{row.offered}</td><td>{row.selected}</td><td>{row.confirmed}</td><td>{percentage(locale, row)}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p>{m.none}</p>}
      <Pagination m={m} offset={offset} total={result.total} update={setOffset} />
    </> : <p role="status">{result.since ? m.noPeriodData : m.noData}</p>)}
  </>
}

export function HomeReviewsAdminPage() {
  const { currentUser, demoMode } = useApp()
  const { language } = useI18n()
  const m = adminMessages[language]
  const locale = language === 'vi' ? 'vi-VN' : 'fr-FR'
  const [tab, setTab] = useState<AdminTab>('overview')
  const access = useHomeReviewsAdmin(currentUser.id, demoMode)

  return <>
    <PageHeader title={m.title} back />
    <div className="admin-dashboard">
      {access.isLoading ? <p role="status">{m.load}</p> : demoMode || !currentUser.id || access.data !== true ? <p role="alert">
        {access.isError && access.error.message !== '42501' ? m.unavailable : m.denied}
      </p> : <>
        <p className="admin-muted">{m.intro}</p>
        <nav aria-label={m.title} className="admin-tabs">
          {tabs.map(section => <button className="secondary-button" type="button" key={section}
            aria-pressed={section === tab} onClick={() => setTab(section)}>{m[section]}</button>)}
        </nav>
        {tab === 'dishes' ? <DishStatistics userId={currentUser.id} m={m} locale={locale} />
          : <Operations key={tab} userId={currentUser.id} tab={tab} m={m} locale={locale} />}
      </>}
    </div>
  </>
}
