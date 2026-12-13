import { AlertTriangle, MessageSquareText, Sparkles, Star } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useSearchParams } from 'react-router-dom'
import { analyticsSession, resolveAnalyticsSelection, type AnalyticsMode, type AnalyticsSelection } from '../lib/analytics-cache'
import { useAnalyticsScroll } from '../lib/use-analytics-scroll'
import { useHistoricalGeneration } from '../lib/use-historical-generation'
import { useApp } from '../app/AppContext'
import { ReputationReport } from '../components/ReputationReport'
import { FindingAuditEntry } from './V9FindingAuditPage'
import { ConsultantReport } from '../components/ConsultantReport'
import { CurrentReports } from '../components/CurrentReports'
import { BrandHeader } from '../components/ui/BrandHeader'
import { StatisticsPage } from './StatisticsPage'
import './StatisticsPage.css'
import { EstablishmentAvatar } from '../components/ui/EstablishmentAvatar'
import { useI18n } from '../i18n'
import {
  buildDemoHistoricalReport,
  formatHistoricalPeriodStart,
  mapHistoricalReport,
  type HistoricalReport,
  type HistoricalReportRow,
} from '../lib/historical-report'
import { supabase } from '../lib/supabase'
import {
  buildDemoWeeklyReport,
  currentVietnamWeekStart,
  formatWeeklyPeriod,
  lastCompletedVietnamWeekStart,
  mapWeeklyReport,
  type WeeklyReport,
  type WeeklyReportRow,
} from '../lib/weekly-report'

interface GenerateWeeklyReportPayload { report?: WeeklyReportRow; error?: string }
type HistoricalFeedback = 'success' | 'error' | 'empty' | null
export function AnalyticsPage() {
  const { language } = useI18n()
  const [params, setParams] = useSearchParams()
  const statistics = params.get('tab') === 'statistics'
  return <><BrandHeader /><nav className="analysis-tabs" aria-label={language === 'fr' ? 'Analyse' : 'Phân tích'}>
    {[false, true].map(value => <button key={String(value)} aria-current={statistics === value ? 'page' : undefined} onClick={() => {
      const next = new URLSearchParams(params); if (value) next.set('tab', 'statistics'); else next.delete('tab'); setParams(next)
    }}>{value ? (language === 'fr' ? 'Statistiques' : 'Thống kê') : (language === 'fr' ? 'Rapport' : 'Báo cáo')}</button>)}
  </nav>{statistics ? <StatisticsPage /> : <ReportPage />}</>
}
function ReportPage() {
  const { reviews, establishments, demoMode, preferredLanguage, currentUser } = useApp()
  const { messages, language } = useI18n()
  const account = currentUser.id ?? currentUser.email
  const cache = analyticsSession(account)
  const snapshot = useSyncExternalStore(cache.subscribe,cache.getSnapshot)
  const [searchParams,setSearchParams] = useSearchParams()
  const pendingSelection=useRef<AnalyticsSelection | null>(null)
  const selection=resolveAnalyticsSelection(searchParams,snapshot.selection,establishments.map(item=>item.id))
  const {establishmentId:resolvedEstablishmentId,mode:periodMode}=selection
  const [requestVersion, setRequestVersion] = useState(0)
  const [demoFeedback, setDemoFeedback] = useState<HistoricalFeedback>(null)
  const generation = useHistoricalGeneration(cache, account, resolvedEstablishmentId, preferredLanguage,
    !demoMode && periodMode === 'historical', establishments.find(item=>item.id===resolvedEstablishmentId)?.reviewReload?.completedAt)
  const historicalGenerating = generation.phase === 'generating' || generation.phase === 'paused'
  const historicalFailed = generation.phase === 'failed'
  const historicalFeedback = demoMode ? demoFeedback : generation.feedback === 'empty' ? 'empty' : generation.phase === 'failed' ? 'error' : generation.feedback
  const historicalProgress = generation.run?.progress_unit==='jev_batches'
    ? generation.run.shared_jev ? `${generation.run.completed_reviews??0} / ${generation.run.total_reviews??0} ${language==='vi'?'đánh giá đã phân tích':'avis analysés'}` : `JEV: ${generation.run.progress} / ${generation.run.total_steps??'—'} ${language==='vi'?'nhóm':'lots'} · ${generation.run.completed_reviews??0} / ${generation.run.total_reviews??0} ${language==='vi'?'đánh giá':'avis'}`
    : generation.run?.total_steps
    ? messages.reputation.progress.replace('{done}', String(generation.run.progress)).replace('{total}', String(generation.run.total_steps))
    : generation.run ? (language === 'vi' ? `${generation.run.progress} bước đã hoàn tất` : `${generation.run.progress} étapes terminées`) : ''
  const periodStart = useMemo(() => periodMode === 'current'
    ? currentVietnamWeekStart()
    : lastCompletedVietnamWeekStart(), [periodMode])

  const selected = establishments.find((item) => item.id === resolvedEstablishmentId)
  const reportCacheKey = selected && preferredLanguage && periodMode !== 'historical' ? `weekly:${selected.id}:${periodStart}:${preferredLanguage}:${periodMode}` : ''
  const cachedReport = snapshot.entries[reportCacheKey]?.report as WeeklyReport | null | undefined
  const historicalCacheKey = selected && preferredLanguage ? `historical:${selected.id}:${preferredLanguage}` : ''
  const cachedHistoricalReport = snapshot.entries[historicalCacheKey]?.report as HistoricalReport | null | undefined
  const activeCacheKey=periodMode==='historical'?historicalCacheKey:reportCacheKey
  const activeEntry=snapshot.entries[activeCacheKey]
  const loading=!demoMode && Boolean(activeEntry?.loading && !activeEntry.report)
  const visibleError=activeEntry?.error && !activeEntry.report ? periodMode==='historical'?messages.analytics.historicalLoadFailed:messages.analytics.loadFailed : null
  useEffect(()=>{
    if(!resolvedEstablishmentId) return
    if(pendingSelection.current) {
      if(pendingSelection.current.establishmentId!==resolvedEstablishmentId || pendingSelection.current.mode!==periodMode) return
      pendingSelection.current=null
    }
    cache.setSelection({establishmentId:resolvedEstablishmentId,mode:periodMode})
    if(searchParams.get('establishment')===resolvedEstablishmentId && searchParams.get('mode')===periodMode) return
    const next=new URLSearchParams(searchParams)
    next.set('establishment',resolvedEstablishmentId);next.set('mode',periodMode)
    setSearchParams(next,{replace:true})
  },[cache,resolvedEstablishmentId,periodMode,searchParams,setSearchParams])
  const changeSelection=(patch:Partial<AnalyticsSelection>)=>{
    const nextSelection={...(pendingSelection.current ?? selection),...patch}
    pendingSelection.current=nextSelection
    cache.setSelection(nextSelection)
    const next=new URLSearchParams(searchParams)
    next.set('establishment',nextSelection.establishmentId);next.set('mode',nextSelection.mode)
    if(patch.establishmentId){next.delete('comparison');next.delete('shared_report');next.delete('variant')}
    setSearchParams(next)
  }
  const demoReport = useMemo(() => selected && preferredLanguage && demoMode
    && periodMode !== 'historical'
    ? buildDemoWeeklyReport(selected.id, reviews, preferredLanguage, selected.currentRating, selected.currentReviewCount, periodMode === 'current')
    : null,
  [demoMode, periodMode, preferredLanguage, reviews, selected])
  const demoHistoricalReport = useMemo(() => selected && preferredLanguage && demoMode && periodMode === 'historical'
    ? buildDemoHistoricalReport(selected.id, reviews, preferredLanguage, selected.currentRating, selected.currentReviewCount)
    : null,
  [demoMode, periodMode, preferredLanguage, reviews, selected])

  useEffect(() => {
    if (!resolvedEstablishmentId || !preferredLanguage || demoMode || !supabase) return
    const historical = periodMode === 'historical'
    const client = supabase
    const readReport=async()=>{
      if (historical) {
        const { data, error: reportError } = await client
          .from('historical_establishment_reports')
          .select('*')
          .eq('establishment_id', resolvedEstablishmentId)
          .eq('preferred_language', preferredLanguage)
          .maybeSingle()
        if(reportError) throw reportError
        return {report:data?mapHistoricalReport(data as HistoricalReportRow):null,revision:data?.updated_at ?? data?.generated_at ?? ''}
      }
      const {data,error:functionError}=await client.functions.invoke<GenerateWeeklyReportPayload>('generate-weekly-report',{
        body:periodMode==='current'?{establishment_id:resolvedEstablishmentId,provisional:true}:{establishment_id:resolvedEstablishmentId,period_start:periodStart},
      })
      if(functionError || !data?.report) throw functionError ?? new Error('REPORT_MISSING')
      return {report:mapWeeklyReport(data.report),revision:data.report.generated_at ?? ''}
    }
    void cache.load(activeCacheKey,readReport,{force:requestVersion>0,revalidate:historical})
    // Saved reports revalidate silently. Active runs are reconciled separately.
    const refresh=()=>{
      if(historical && document.visibilityState==='visible') void cache.load(activeCacheKey,readReport,{revalidate:true})
    }
    const online=()=>{if(historical) void cache.load(activeCacheKey,readReport,{force:true,revalidate:true})}
    window.addEventListener('focus',refresh)
    document.addEventListener('visibilitychange',refresh)
    window.addEventListener('online',online)
    return ()=>{window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('online',online)}
  }, [cache,activeCacheKey,demoMode,periodMode,periodStart,preferredLanguage,requestVersion,resolvedEstablishmentId])

  const generateHistoricalReport = async () => {
    if (!selected || !preferredLanguage) return
    if (!demoMode) { await generation.start(); return }
    if (!demoHistoricalReport || demoHistoricalReport.storedReviewsCount === 0) { setDemoFeedback('empty'); return }
    cache.put(historicalCacheKey,demoHistoricalReport)
    setDemoFeedback('success')
  }

  const visibleReport = demoReport ?? cachedReport ?? null
  const visibleHistoricalReport = demoHistoricalReport ?? cachedHistoricalReport ?? null
  const historicalReadKey = JSON.stringify([account, historicalCacheKey, selected?.reviewReload?.completedAt,
    searchParams.get('comparison'), searchParams.get('shared_report'), searchParams.get('variant')])
  const [readyHistoricalReport, setReadyHistoricalReport] = useState<string | null>(null)
  const onHistoricalReportReady = useCallback((ready: boolean) => {
    setReadyHistoricalReport(ready ? historicalReadKey : null)
  }, [historicalReadKey])
  const scrollReady = periodMode === 'historical' && !demoMode
    ? readyHistoricalReport === historicalReadKey
    : Boolean(periodMode === 'historical' ? visibleHistoricalReport : visibleReport)
  useAnalyticsScroll(cache, selected ? `${selected.id}:${periodMode}:${preferredLanguage}` : '', scrollReady)
  const periodLabel = visibleReport ? formatWeeklyPeriod(visibleReport.periodStart, visibleReport.periodEnd, language) : ''
  const number = new Intl.NumberFormat(language === 'vi' ? 'vi-VN' : 'fr-FR')

  const generationStage=language==='vi'?{preparing:'Chuẩn bị dữ liệu',jev:'Phân tích đánh giá mới',shared_wait:'Đang phân tích đánh giá',prepare_evidence:'Chuẩn bị báo cáo',measure_sol:'Chuẩn bị báo cáo',sol:'Soạn báo cáo',validate_sol:'Kiểm tra và lưu báo cáo'}:{preparing:'Préparation du corpus',jev:'Analyse des nouveaux avis',shared_wait:'Analyse des avis en cours',prepare_evidence:'Préparation du rapport',measure_sol:'Préparation du rapport',sol:'Rédaction du rapport',validate_sol:'Contrôles et sauvegarde'};
  const historicalAction=(hasReport=!!visibleHistoricalReport)=>(<div className="historical-report-action" data-generation-request-id={generation.run?.request_id}>
        <button className={`${hasReport?'secondary-button':'primary-button'} historical-generate-button`} type="button" onClick={() => void generateHistoricalReport()} disabled={historicalGenerating} aria-describedby={historicalFailed?'report-restart-cost':undefined}>
          {historicalGenerating ? <span className="weekly-report-spinner" aria-hidden="true"/> : <Sparkles aria-hidden="true"/>}
          <span>{historicalGenerating ? (generation.run?.status === 'queued' ? (language === 'vi' ? 'Đang chuẩn bị phân tích…' : 'Analyse en préparation…') : (language === 'vi' ? 'Đang phân tích' : 'Analyse en cours')) : historicalFailed ? (language==='fr'?'Recommencer le rapport':'Tạo lại báo cáo từ đầu') : hasReport ? (language==='fr'?'Mettre à jour le rapport':'Cập nhật báo cáo') : (language==='fr'?'Créer un rapport':'Tạo báo cáo')}</span>
        </button>
        {historicalFailed && <small id="report-restart-cost">{language==='fr'?'Recommencer peut entraîner de nouveaux frais.':'Tạo lại báo cáo có thể phát sinh thêm chi phí.'}</small>}
        {generation.feedback==='already_running' && <p role="status">{language==='fr'?'Un rapport est déjà en cours pour cet établissement.':'Cơ sở này đang có báo cáo được xử lý.'}</p>}
        {historicalGenerating && historicalProgress && <small role="status">{historicalProgress}</small>}
        {historicalGenerating && generation.run?.stage && <small role="status">{generationStage[generation.run.stage as keyof typeof generationStage]}</small>}
        {historicalGenerating && <small role="status">{language === 'vi' ? 'Bạn có thể đóng ứng dụng. Máy chủ sẽ tiếp tục phân tích.' : 'Vous pouvez fermer l’application. L’analyse continue côté serveur.'}</small>}
        {historicalFeedback === 'success' && <p className="historical-feedback success" role="status">{messages.analytics.historicalUpdated}</p>}
        {historicalFeedback === 'empty' && <p className="historical-feedback" role="status">{messages.analytics.historicalNoData}</p>}
        {historicalFeedback === 'error' && <p className="historical-feedback error" role="alert">{messages.analytics.historicalGenerationFailed}</p>}
      </div>)

  return <>
    <section className="reference-intro analytics-intro analysis-intro">
      <h1>{language==='fr'?'Analyse des avis':'Phân tích đánh giá'}</h1>
    </section>
    {establishments.length > 0 && <div className="analytics-filters weekly-report-filter">
      {establishments.length===1?<p className="analysis-restaurant-name">{selected?.name}</p>:<><label htmlFor="weekly-establishment">{messages.analytics.establishmentLabel}</label>
      <select id="weekly-establishment" value={resolvedEstablishmentId} onChange={(event) => changeSelection({establishmentId:event.target.value})}>
        {establishments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      </>}
      <details className="analysis-generation-options"><summary>{language==='fr'?'Options de génération':'Tùy chọn tạo báo cáo'}</summary>
      <label htmlFor="weekly-period-mode">{messages.analytics.periodLabel}</label>
      <select id="weekly-period-mode" value={periodMode} onChange={(event) => changeSelection({mode:event.target.value as AnalyticsMode})}>
        <option value="current">{messages.analytics.currentWeek}</option>
        <option value="completed">{messages.analytics.completedWeek}</option>
        <option value="historical">{messages.analytics.historicalMode}</option>
      </select></details>
    </div>}

    {!establishments.length && <section className="weekly-report-state card"><p>{messages.analytics.noEstablishment}</p></section>}
    {loading && <section className="weekly-report-state card" data-testid="analytics-initial-loading" aria-live="polite"><span className="weekly-report-spinner"/><p>{messages.reputation.loadingReport}</p></section>}
    {visibleError && <section className="weekly-report-state card" role="alert"><AlertTriangle/><p>{visibleError}</p><button className="secondary-button" onClick={() => setRequestVersion((value) => value + 1)}>{messages.common.retry}</button></section>}

    {selected && periodMode === 'historical' && <CurrentReports key={`${account}:${selected.id}:${preferredLanguage}`} current={visibleHistoricalReport} account={account} establishmentId={selected.id} languageKey={preferredLanguage} reloadCompletedAt={selected.reviewReload?.completedAt} generating={historicalGenerating} generationRevision={`${generation.phase}:${generation.run?.generation_id??""}`} generationAction={historicalAction} enabled={!demoMode&&!!supabase} onReportReady={onHistoricalReportReady}><div className="weekly-report historical-report">
      <section className="weekly-report-hero card">
        {!visibleHistoricalReport?.consultant && <EstablishmentAvatar id={selected.id} name={selected.name} photoUrl={selected.photoUrl} large />}
        <div>
          <div className="weekly-report-label"><span className="eyebrow">{messages.analytics.historicalAnalysis}</span></div>
          {!visibleHistoricalReport?.consultant && <h2>{selected.name}</h2>}
          <p className="weekly-period">{visibleHistoricalReport ? `${formatHistoricalPeriodStart(visibleHistoricalReport.periodStart, language)} ${messages.reputation.until} ${new Date(visibleHistoricalReport.periodEnd).toLocaleDateString(language === 'vi' ? 'vi-VN' : 'fr-FR', {timeZone:'Asia/Ho_Chi_Minh'})}` : messages.analytics.historicalMode}</p>
          {!visibleHistoricalReport?.consultant && <div className="weekly-google-metrics">
            <strong>{(visibleHistoricalReport?.googleRating ?? selected.currentRating) === null ? '—' : (visibleHistoricalReport?.googleRating ?? selected.currentRating).toLocaleString(language === 'vi' ? 'vi-VN' : 'fr-FR', { maximumFractionDigits: 1 })} <Star aria-hidden="true"/></strong>
            <span>{(visibleHistoricalReport?.googleTotalReviews ?? selected.currentReviewCount) === null ? messages.analytics.snapshotUnavailable : `${number.format(visibleHistoricalReport?.googleTotalReviews ?? selected.currentReviewCount)} ${messages.analytics.googleReviews}`}</span>
          </div>}
          {visibleHistoricalReport?.reputation && <div className="reputation-sample-note">
            <p>{(visibleHistoricalReport.dataComplete ? messages.reputation.complete
              : messages.reputation.recent)
              .replace('{count}', number.format(visibleHistoricalReport.storedReviewsCount))}</p>
            {!visibleHistoricalReport.dataComplete && <small>{messages.reputation.partial}</small>}
            {visibleHistoricalReport.reputation.source_undated_count > 0 && <p>{messages.reputation.undated.replace('{count}',String(visibleHistoricalReport.reputation.source_undated_count))}</p>}
          </div>}

        </div>
      </section>


      {visibleHistoricalReport && (visibleHistoricalReport.consultant ? <><ConsultantReport report={visibleHistoricalReport.consultant}/>{visibleHistoricalReport.consultant.version===9&&visibleHistoricalReport.consultant.analysis_pipeline?.source_generation_id==='307025ef-05b1-401e-8f6d-e48ca5677553'&&<FindingAuditEntry/>}</> : <ReputationReport report={visibleHistoricalReport} />)}

    </div></CurrentReports>}

    {selected && periodMode !== 'historical' && visibleReport && <div className="weekly-report">
      <section className="weekly-report-hero card">
        <EstablishmentAvatar id={selected.id} name={selected.name} photoUrl={selected.photoUrl} large />
        <div>
          <div className="weekly-report-label"><span className="eyebrow">{messages.analytics.weeklyReport}</span>{visibleReport.provisional && <span className="weekly-provisional">{messages.analytics.provisionalReport}</span>}</div>
          <h2>{selected.name}</h2>
          <p className="weekly-period">{periodLabel}</p>
          <div className="weekly-google-metrics">
            <strong>{visibleReport.googleRating === null ? '—' : visibleReport.googleRating.toLocaleString(language === 'vi' ? 'vi-VN' : 'fr-FR', { maximumFractionDigits: 1 })} <Star aria-hidden="true"/></strong>
            <span>{visibleReport.googleTotalReviews === null ? messages.analytics.snapshotUnavailable : `${number.format(visibleReport.googleTotalReviews)} ${messages.analytics.googleReviews}`}</span>
          </div>
        </div>
      </section>

      {!visibleReport.dataComplete && <section className="weekly-data-warning card" role="status">
        <AlertTriangle aria-hidden="true"/>
        <div><strong>{messages.analytics.dataPartial}</strong><p>{messages.analytics.dataPartialDetail}</p></div>
      </section>}

      <section className="weekly-section">
        <div className="weekly-section-heading"><span className="eyebrow">01</span><h2>{messages.analytics.overview}</h2></div>
        <div className="weekly-kpis">
          <article className="weekly-kpi card"><MessageSquareText/><strong>{visibleReport.dataComplete ? visibleReport.newReviewsCount : '—'}</strong><span>{messages.analytics.newReviews}</span></article>
          <article className="weekly-kpi card negative"><AlertTriangle/><strong>{visibleReport.negativeReviewsCount}</strong><span>{visibleReport.dataComplete ? messages.analytics.negativeReviews : messages.analytics.knownNegativeReviews}</span></article>
          <article className="weekly-kpi card"><span className="weekly-percent">%</span><strong>{visibleReport.dataComplete ? `${visibleReport.negativeRate.toLocaleString(language === 'vi' ? 'vi-VN' : 'fr-FR', { maximumFractionDigits: 1 })} %` : '—'}</strong><span>{messages.analytics.negativeRate}</span></article>
          <article className="weekly-kpi card ready"><Sparkles/><strong>{visibleReport.readyRepliesCount}</strong><span>{messages.analytics.readyReplies}</span></article>
        </div>
      </section>

      <section className="weekly-section">
        <div className="weekly-section-heading"><span className="eyebrow">02</span><h2>{messages.analytics.weeklySummary}</h2></div>
        <article className="weekly-summary card">
          <Sparkles aria-hidden="true"/>
          {!visibleReport.dataComplete && visibleReport.aiStatus === 'completed' && visibleReport.aiWeeklySummary
            ? <div><span className="weekly-partial-summary-note">{messages.analytics.summaryAvailableReviews}</span><p>{visibleReport.aiWeeklySummary}</p></div>
            : !visibleReport.dataComplete
            ? <p>{messages.analytics.partialSummaryUnavailable}</p>
            : visibleReport.aiStatus === 'completed' && visibleReport.aiWeeklySummary
            ? <p>{visibleReport.aiWeeklySummary}</p>
            : <p>{visibleReport.aiStatus === 'failed' ? messages.analytics.summaryFailed : messages.analytics.generating}</p>}
        </article>
      </section>
    </div>}
  </>
}
