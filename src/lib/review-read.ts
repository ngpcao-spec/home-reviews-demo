import { customerRatingStats } from '../../supabase/functions/_shared/customer-ratings'
import type { AiStatus, PreferredLanguage, Review, ReviewStatus } from '../types/domain'
import { isAttentionReview, isNegativeReview, REVIEWS_PAGE_SIZE } from './review-list'
import { localizedReviewText } from './review-translation'
import { supabase } from './supabase'

type LocalizedReplyDraft = {
  language: PreferredLanguage
  ai_suggested_reply: string | null
  draft_text: string | null
  draft_updated_at: string | null
  draft_version: number
  translated_reply_text: string | null
  translated_reply_language: string | null
  translated_from_draft_version: number | null
  translated_at: string | null
  ai_status: AiStatus
  ai_error: string | null
}

type ReviewRow = {
  id: string
  organization_id: string
  establishment_id: string
  external_review_id: string
  author_name: string
  rating: number
  text?: string
  original_text: string | null
  original_language: string | null
  language: string | null
  published_at: string | null
  created_at: string
  review_url: string | null
  historical_import: boolean
  has_negative_feedback: boolean | null
  status: ReviewStatus
  localized_ai_status?: AiStatus | null
  review_detailed_rating?: Record<string, unknown> | null
  review_context?: Record<string, unknown> | null
  negative_feedback_summary?: string | null
  negative_feedback_checked_at?: string | null
  ai_detected_language?: string | null
  ai_analyzed_at?: string | null
  ai_status?: AiStatus | null
  ai_error?: string | null
  review_reply_drafts?: LocalizedReplyDraft[] | null
}

const REVIEW_PREVIEW = 'id,organization_id,establishment_id,external_review_id,author_name,rating,text,original_text,original_language,language,published_at,created_at,review_url,historical_import,has_negative_feedback,status'
const REVIEW_DETAIL = `${REVIEW_PREVIEW},review_detailed_rating,review_context,negative_feedback_summary,negative_feedback_checked_at,ai_detected_language,ai_analyzed_at,ai_status,review_reply_drafts(language,ai_suggested_reply,draft_text,draft_updated_at,draft_version,translated_reply_text,translated_reply_language,translated_from_draft_version,translated_at,ai_status,ai_error)` as const

export type ReviewCounters = {
  review_count: number
  average_rating: number
  negative_count: number
  negative_pending: number
  attention_total: number
  attention_pending: number
  attention_processed: number
}
export type ReviewOverview = Record<string, ReviewCounters>
export const EMPTY_REVIEW_COUNTERS: ReviewCounters = {
  review_count: 0, average_rating: 0, negative_count: 0, negative_pending: 0,
  attention_total: 0, attention_pending: 0, attention_processed: 0,
}

export type ReviewFilter = {
  kind: 'attention' | 'negative'
  status: 'all' | 'to_process' | 'processed'
  establishmentId?: string
  rating?: number
}
export type ReviewCursor = { date: string; id: string }
export type ReviewPage = { rows: Review[]; next: ReviewCursor | null }
export type ReviewCorpus = {
  textCount: number
  firstAt: string | null
  lastAt: string | null
  stats: ReturnType<typeof customerRatingStats>
}
export type ReviewReads = {
  page: ReviewPage
  previews: Review[]
  corpus: ReviewCorpus
}
export type ReviewReadCache = { [K in keyof ReviewReads]: Record<string, ReviewReads[K]> }
export const EMPTY_REVIEW_READ_CACHE: ReviewReadCache = { page: {}, previews: {}, corpus: {} }

export function reviewPageKey(filter: ReviewFilter, language: PreferredLanguage, cursor?: ReviewCursor | null) {
  return JSON.stringify([language, filter.kind, filter.status, filter.establishmentId, filter.rating, cursor?.date, cursor?.id])
}

// Used for demo data and to restore the snapshots saved by the previous client.
export function overviewFromCachedReviews(reviews: Review[]): ReviewOverview {
  const counts: ReviewOverview = {}
  for (const review of reviews) {
    const row = counts[review.establishmentId] ??= { ...EMPTY_REVIEW_COUNTERS }
    row.review_count += 1
    row.average_rating += review.rating
    if (isNegativeReview(review)) {
      row.negative_count += 1
      if (review.status === 'to_process') row.negative_pending += 1
    }
    if (isAttentionReview(review)) {
      row.attention_total += 1
      if (review.status === 'to_process') row.attention_pending += 1
      if (review.status === 'processed') row.attention_processed += 1
    }
  }
  for (const row of Object.values(counts)) row.average_rating /= row.review_count
  return counts
}

export function corpusFromCachedReviews(reviews: Review[]): ReviewCorpus {
  const dates = reviews.filter(r => r.hasGooglePublicationDate !== false)
    .map(r => r.publishedAt).filter(d => Number.isFinite(Date.parse(d))).sort()
  return {
    textCount: reviews.filter(r => (r.originalText ?? r.reviewText).trim()).length,
    firstAt: dates[0] ?? null,
    lastAt: dates.at(-1) ?? null,
    stats: customerRatingStats(reviews.map(r => ({ id: r.id, rating: r.rating, review_detailed_rating: r.reviewDetailedRating }))),
  }
}

function mapReview(row: ReviewRow, language: PreferredLanguage): Review {
  const actionable = row.rating <= 3 || (row.rating === 4 && row.has_negative_feedback === true)
  const localized = localizedReviewText(row.original_text || row.text || '', null, language)
  const draft = row.review_reply_drafts?.find(item => item.language === language)
  return {
    id: row.id,
    organizationId: row.organization_id,
    establishmentId: row.establishment_id,
    externalReviewId: row.external_review_id,
    authorName: row.author_name,
    rating: row.rating,
    reviewText: localized.displayText,
    originalText: localized.originalText,
    translatedText: localized.translatedText,
    reviewDetailedRating: row.review_detailed_rating,
    reviewContext: row.review_context,
    reviewLanguage: row.original_language ?? row.language ?? 'fr',
    publishedAt: row.published_at ?? row.created_at,
    hasGooglePublicationDate: Boolean(row.published_at),
    sourceUrl: row.review_url ?? '',
    isHistoricalImport: row.historical_import,
    requiresAction: actionable,
    hasNegativeFeedback: row.has_negative_feedback === true,
    negativeFeedbackSummary: row.negative_feedback_summary ?? undefined,
    negativeFeedbackCheckedAt: row.negative_feedback_checked_at ?? undefined,
    status: actionable && row.status === 'new' ? 'to_process' : row.status,
    aiSuggestedReply: draft?.ai_suggested_reply ?? undefined,
    aiSuggestedReplyLanguage: draft?.language,
    replyDraftText: draft?.draft_text ?? undefined,
    replyDraftLanguage: draft?.language,
    replyDraftUpdatedAt: draft?.draft_updated_at ?? undefined,
    replyDraftVersion: draft?.draft_version ?? 0,
    translatedReplyText: draft?.translated_reply_text ?? undefined,
    translatedReplyLanguage: draft?.translated_reply_language ?? undefined,
    translatedFromDraftVersion: draft?.translated_from_draft_version ?? undefined,
    translatedReplyAt: draft?.translated_at ?? undefined,
    hasLocalizedReply: Boolean(draft?.draft_text && draft.ai_status === 'completed'),
    hasLegacyCompletedAnalysis: row.ai_status === 'completed',
    aiDetectedLanguage: row.ai_detected_language ?? undefined,
    aiAnalyzedAt: row.ai_analyzed_at ?? undefined,
    aiStatus: draft?.ai_status ?? row.localized_ai_status ?? (row.ai_status === 'completed' ? 'pending' : row.ai_status ?? undefined),
    aiError: draft?.ai_error ?? undefined,
  }
}

export async function readReviewOverview(): Promise<ReviewOverview> {
  if (!supabase) throw new Error('SUPABASE_NOT_CONFIGURED')
  const { data, error } = await supabase.rpc('home_review_overview')
  if (error) throw error
  return Object.fromEntries((data as Array<ReviewCounters & { establishment_id: string }>)
    .map(({ establishment_id, ...counts }) => [establishment_id, counts]))
}

export async function readReviewPage(filter: ReviewFilter, language: PreferredLanguage, cursor?: ReviewCursor | null): Promise<ReviewPage> {
  if (!supabase) throw new Error('SUPABASE_NOT_CONFIGURED')
  const { data, error } = await supabase.rpc('home_review_feed', {
    p_language: language, p_kind: filter.kind, p_status: filter.status,
    p_establishment: filter.establishmentId ?? null, p_rating: filter.rating ?? null,
    p_before_at: cursor?.date ?? null, p_before_id: cursor?.id ?? null,
  })
  if (error) throw error
  const page = data as ReviewRow[]
  const rows = page.slice(0, REVIEWS_PAGE_SIZE).map(row => mapReview(row, language))
  const last = rows.at(-1)
  return { rows, next: last && page.length > REVIEWS_PAGE_SIZE ? { date: last.publishedAt, id: last.id } : null }
}

export async function readNotificationReviews(ids: string[], language: PreferredLanguage) {
  if (!supabase) throw new Error('SUPABASE_NOT_CONFIGURED')
  if (!ids.length) return []
  const { data, error } = await supabase.from('reviews').select(REVIEW_PREVIEW).in('id', ids)
  if (error) throw error
  return (data as ReviewRow[]).map(row => mapReview(row, language))
}

export async function readReviewDetail(id: string, language: PreferredLanguage) {
  if (!supabase) throw new Error('SUPABASE_NOT_CONFIGURED')
  const { data, error } = await supabase.from('reviews').select(REVIEW_DETAIL)
    .eq('id', id).eq('review_reply_drafts.language', language).maybeSingle()
  if (error) throw error
  return data ? mapReview(data as ReviewRow, language) : null
}

export async function readReviewCorpus(id: string): Promise<ReviewCorpus> {
  if (!supabase) throw new Error('SUPABASE_NOT_CONFIGURED')
  const { data, error } = await supabase.rpc('home_review_corpus', { p_establishment: id })
  if (error) throw error
  const { text_count, first_at, last_at, rating_rows } = data as {
    text_count: number; first_at: string | null; last_at: string | null; rating_rows: Parameters<typeof customerRatingStats>[0]
  }
  return { textCount: text_count, firstAt: first_at, lastAt: last_at, stats: customerRatingStats(rating_rows) }
}
