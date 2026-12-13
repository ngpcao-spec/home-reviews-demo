import { Check, Clipboard, ExternalLink, Languages, LoaderCircle, RefreshCw, Sparkles } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../app/AppContext'
import { EstablishmentAvatar } from '../components/ui/EstablishmentAvatar'
import { PageHeader } from '../components/ui/PageHeader'
import { relativeTime } from '../lib/format'
import { useI18n } from '../i18n'
import { GoogleReviewDetails } from '../components/reviews/GoogleReviewDetails'
import {ReviewDisplayText} from '../components/reviews/ReviewDisplayText'
import type { Establishment, Review } from '../types/domain'
import { useReviewDetail } from '../lib/use-review-reads'
import { ReviewReadState } from '../components/ReviewReadState'

function baseLanguage(language?: string | null) {
  return language?.trim().toLowerCase().split(/[-_]/)[0] ?? ''
}

const requestedLocalizedDrafts = new Set<string>()

export function ReviewDetailPage() {
  const { id } = useParams()
  const { establishments, preferredLanguage } = useApp()
  const { messages } = useI18n()
  const { review, busy, failed, canEdit, retry } = useReviewDetail(id)
  const establishment = establishments.find(item => item.id === review?.establishmentId)
  if (!review || !establishment) {
    return <><PageHeader title={messages.nav.reviews} back/>{busy || failed
      ? <ReviewReadState loading={busy} retry={retry}/>
      : <div className="empty-state"><h2>{messages.reviews.notFound}</h2></div>}</>
  }
  return <ReviewEditor key={review.id + ':' + preferredLanguage} {...{review, establishment, canEdit, busy, retry}}/>
}

function ReviewEditor({ review, establishment, canEdit, busy, retry }: {
  review: Review; establishment: Establishment; canEdit: boolean; busy: boolean; retry: () => void
}) {
  const { currentUser, preferredLanguage, generateResponse, saveReplyDraft, translateReply, logAction, pushToast } = useApp()
  const { messages } = useI18n()
  const persistedDraft = review.replyDraftText ?? review.aiSuggestedReply ?? ''
  const [response, setResponse] = useState(persistedDraft)
  const [generating, setGenerating] = useState(false)
  const [translating, setTranslating] = useState(false)
  const [copied, setCopied] = useState(false)
  const pendingSave = useRef<{ text: string; promise: Promise<number> } | null>(null)

  const persistDraft = (text: string) => {
    if (pendingSave.current?.text === text) return pendingSave.current.promise
    const previous = pendingSave.current?.promise.catch(() => 0) ?? Promise.resolve(0)
    const promise = previous.then(() => saveReplyDraft(review.id, text))
    pendingSave.current = { text, promise }
    void promise.finally(() => {
      if (pendingSave.current?.promise === promise) pendingSave.current = null
    }).catch(() => undefined)
    return promise
  }

  useEffect(() => {
    setResponse(persistedDraft)
  }, [persistedDraft])

  useEffect(() => {
    logAction(review.id, 'opened')
  }, [review.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!canEdit || !preferredLanguage || !review.hasLegacyCompletedAnalysis || review.hasLocalizedReply || review.aiStatus !== 'pending') return
    const key = `${currentUser?.id}:${review.id}:${preferredLanguage}`
    if (requestedLocalizedDrafts.has(key)) return
    requestedLocalizedDrafts.add(key)
    setGenerating(true)
    void generateResponse(review.id)
      .then((generated) => {
        setResponse(generated)
        pushToast(messages.reviews.analysisCompleted)
      })
      .catch(() => pushToast(messages.reviews.analysisRetryFailed))
      .finally(() => setGenerating(false))
  }, [canEdit, currentUser?.id, review.id, preferredLanguage, review.hasLegacyCompletedAnalysis, review.hasLocalizedReply, review.aiStatus]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!canEdit || response === persistedDraft) return
    const timer = window.setTimeout(() => {
      void persistDraft(response).catch(() => pushToast(messages.reviews.draftSaveFailed))
    }, 700)
    return () => window.clearTimeout(timer)
  }, [review.id, response, persistedDraft, canEdit]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleGenerate = async () => {
    if (!canEdit) return
    const manuallyEdited = Boolean(response) && response !== (review.aiSuggestedReply ?? '')
    if (manuallyEdited && !window.confirm(messages.reviews.confirmRegenerate)) return
    setGenerating(true)
    try {
      setResponse(await generateResponse(review.id))
      pushToast(messages.reviews.analysisCompleted)
    } catch {
      pushToast(messages.reviews.analysisRetryFailed)
    } finally {
      setGenerating(false)
    }
  }

  const openMaps = () => {
    logAction(review.id, 'opened_google_maps')
    window.open(review.sourceUrl || establishment.googleMapsUrl, '_blank', 'noopener,noreferrer')
  }

  const needsLocalizedDraft = Boolean(review.hasLegacyCompletedAnalysis && !review.hasLocalizedReply)
  const statusCopy = review.aiStatus === 'failed'
    ? messages.reviews.analysisFailed
    : needsLocalizedDraft ? messages.reviews.prepareReply : messages.reviews.analysisPending
  const draftDirty = response !== persistedDraft
  const sourceLanguage = baseLanguage(review.replyDraftLanguage ?? preferredLanguage)
  const clientLanguage = baseLanguage(review.reviewLanguage ?? review.aiDetectedLanguage)
  const translationRequired = Boolean(sourceLanguage && clientLanguage && sourceLanguage !== clientLanguage)
  const translationStale = Boolean(review.translatedReplyText) && (
    draftDirty || review.translatedFromDraftVersion !== (review.replyDraftVersion ?? 0)
  )
  const translationReady = Boolean(review.translatedReplyText) && !translationStale

  const handleTranslate = async () => {
    if (!canEdit) return
    setTranslating(true)
    try {
      const version = draftDirty
        ? await persistDraft(response)
        : review.replyDraftVersion ?? 0
      await translateReply(review.id, version)
      pushToast(messages.reviews.translationReady)
    } catch {
      pushToast(messages.reviews.translationFailed)
    } finally {
      setTranslating(false)
    }
  }

  const finalReply = translationRequired ? review.translatedReplyText ?? '' : response
  const handleCopy = async () => {
    if (!finalReply || (translationRequired && !translationReady)) return
    await navigator.clipboard.writeText(finalReply)
    logAction(review.id, 'response_copied')
    setCopied(true)
    pushToast(messages.reviews.replyCopied)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return <><PageHeader title={messages.reviews.detailTitle} back action={<span/>}/>
    <section className="review-detail card">
      <div className="review-establishment">
        <EstablishmentAvatar id={establishment.id} name={establishment.name} large photoUrl={establishment.photoUrl}/>
        <div><strong>{establishment.name}</strong><span>{relativeTime(review.publishedAt)}</span><b className={`detail-rating rating-${review.rating}`}>{review.rating} ★</b></div>
      </div>
      <h2 className="review-section-label">{messages.reviews.reviewLabel}</h2>
      <ReviewDisplayText review={review} quote/>
      <span className="author">— {review.authorName}</span>
    </section>

    <GoogleReviewDetails ratings={review.reviewDetailedRating} context={review.reviewContext} language={preferredLanguage ?? 'fr'}/>

    {!canEdit && <ReviewReadState loading={busy} retry={retry}/>}

    {!response && canEdit && <section className="response-panel card">
      <div className="response-title"><h2><Sparkles size={18}/>{messages.reviews.suggestedReply}</h2></div>
      <div className="ai-empty"><p>{statusCopy}</p><button className="secondary-button" onClick={handleGenerate} disabled={generating}>{generating ? <LoaderCircle className="spin"/> : <RefreshCw size={17}/>} {generating ? '…' : needsLocalizedDraft ? messages.reviews.prepareReply : messages.reviews.relaunch}</button></div>
    </section>}

    {response
      ? <>
          <section className="response-panel card">
            <div className="response-title"><h2><Sparkles size={18}/>{messages.reviews.suggestedReply}</h2><span>{messages.reviews.reviewBeforePublishing}</span></div>
            <textarea value={response} readOnly={!canEdit} onChange={(event) => setResponse(event.target.value)} rows={9} aria-label={messages.reviews.suggestedReply}/>
            <div className="response-grid">
              <button className="secondary-button" onClick={handleGenerate} disabled={!canEdit || generating}>{generating ? <LoaderCircle className="spin"/> : <RefreshCw size={17}/>} {messages.reviews.regenerate}</button>
              {translationRequired
                ? <button className="primary-button" onClick={handleTranslate} disabled={!canEdit || translating || !response.trim()}>{translating ? <LoaderCircle className="spin"/> : <Languages size={18}/>} {translationStale ? messages.reviews.retranslate : messages.reviews.translateForClient}</button>
                : <button className="primary-button" onClick={handleCopy} disabled={!response.trim()}>{copied ? <Check/> : <Clipboard/>}{copied ? messages.reviews.copied : messages.reviews.copy}</button>}
            </div>
          </section>

          {translationRequired && review.translatedReplyText && <section className={`response-panel client-reply card${translationStale ? ' stale' : ''}`}>
            <div className="response-title"><h2><Languages size={18}/>{messages.reviews.clientLanguageReply}</h2><span>{translationStale ? messages.reviews.translationOutdated : messages.reviews.translationReady}</span></div>
            <div className="translated-reply-copy">{review.translatedReplyText}</div>
            <div className="response-grid">
              <button className="primary-button" onClick={handleCopy} disabled={translationStale}>{copied ? <Check/> : <Clipboard/>}{copied ? messages.reviews.copied : messages.reviews.copy}</button>
              {translationStale && <button className="secondary-button" onClick={handleTranslate} disabled={!canEdit || translating}>{translating ? <LoaderCircle className="spin"/> : <RefreshCw size={17}/>} {messages.reviews.retranslate}</button>}
              <button className="secondary-button response-map-button" onClick={openMaps}><ExternalLink size={17}/>{messages.reviews.openMaps}</button>
            </div>
          </section>}

          {(!translationRequired || !review.translatedReplyText) && <div className="detail-actions"><button className="secondary-button full-width" onClick={openMaps}><ExternalLink size={18}/>{messages.reviews.openMaps}</button></div>}
        </>
      : <div className="detail-actions"><button className="secondary-button full-width" onClick={openMaps}><ExternalLink size={18}/>{messages.reviews.openMaps}</button></div>}
  </>
}
