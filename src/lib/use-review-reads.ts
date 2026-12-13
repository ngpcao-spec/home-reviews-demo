import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { useApp } from '../app/AppContext'
import { attentionReviews, recentNegativeReviews, sortReviewsNewest } from './review-list'
import {
  corpusFromCachedReviews, readNotificationReviews, readReviewCorpus, readReviewPage, reviewPageKey,
  type ReviewCursor, type ReviewFilter,
} from './review-read'

const readOptions = { networkMode: 'always', retry: false, refetchOnReconnect: false, initialDataUpdatedAt: 0 } as const
const online = () => navigator.onLine
function subscribeToConnection(update: () => void) {
  window.addEventListener('online', update)
  window.addEventListener('offline', update)
  return () => {
    window.removeEventListener('online', update)
    window.removeEventListener('offline', update)
  }
}

export function useReviewFeed(filter: ReviewFilter, enabled = true) {
  const app = useApp()
  const live = Boolean(app.isAuthenticated && app.currentUser?.id && app.preferredLanguage && !app.demoMode)
  const language = app.preferredLanguage ?? 'fr'
  const firstKey = reviewPageKey(filter, language)
  const firstPage = app.reviewReads?.page[firstKey]
  const query = useInfiniteQuery({
    ...readOptions,
    queryKey: ['review-feed', app.currentUser?.id, app.reviewRevision, firstKey],
    enabled: live && enabled,
    initialPageParam: null as ReviewCursor | null,
    initialData: firstPage && { pages: [firstPage], pageParams: [null] },
    queryFn: async ({ pageParam }) => {
      const key = reviewPageKey(filter, language, pageParam)
      const cached = app.reviewReads.page[key]
      if (cached && !navigator.onLine) return cached
      return app.rememberReviewRead('page', key, () => readReviewPage(filter, language, pageParam))
    },
    getNextPageParam: page => page.next,
  })
  const local = !live || (app.legacyReviewSnapshot && !query.data && (query.isError || !navigator.onLine))
  const reviews = local ? app.reviews.filter(review =>
    (!filter.establishmentId || review.establishmentId === filter.establishmentId)
    && (!filter.rating || review.rating === filter.rating)
    && (filter.status === 'all' || review.status === filter.status)) : []
  return {
    local,
    rows: local ? (filter.kind === 'negative' ? recentNegativeReviews(reviews) : sortReviewsNewest(attentionReviews(reviews)))
      : Array.from(new Map(query.data?.pages.flatMap(page => page.rows.map(row => [row.id, row] as const))).values()),
    loading: live && enabled && !local && !query.data && query.isPending,
    failed: live && enabled && query.isError && (!query.data || query.isFetchNextPageError) && !local,
    hasMore: query.hasNextPage,
    loadingMore: query.isFetchingNextPage,
    loadMore: () => void query.fetchNextPage(),
    retry: () => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch()),
  }
}

export function useNotificationReviewPreviews(ids: string[]) {
  const app = useApp()
  const language = app.preferredLanguage ?? 'fr'
  const key = JSON.stringify([language, ...ids])
  const query = useQuery({
    ...readOptions,
    queryKey: ['notification-reviews', app.currentUser?.id, app.reviewRevision, key],
    enabled: Boolean(app.isAuthenticated && app.preferredLanguage && ids.length && !app.demoMode),
    initialData: app.reviewReads?.previews[key],
    queryFn: () => app.rememberReviewRead('previews', key, () => readNotificationReviews(ids, language)),
  })
  return query.data ?? app.reviews
}

export function useReviewCorpus(establishmentId: string) {
  const app = useApp()
  const live = Boolean(app.isAuthenticated && app.preferredLanguage && !app.demoMode)
  const query = useQuery({
    ...readOptions,
    queryKey: ['review-corpus', app.currentUser?.id, app.reviewRevision, establishmentId],
    enabled: live,
    initialData: app.reviewReads?.corpus[establishmentId],
    queryFn: () => app.rememberReviewRead('corpus', establishmentId, () => readReviewCorpus(establishmentId)),
  })
  const local = !live || (app.legacyReviewSnapshot && !query.data && (query.isError || !navigator.onLine))
  return {
    data: local ? corpusFromCachedReviews(app.reviews.filter(row => row.establishmentId === establishmentId)) : query.data,
    loading: live && query.isPending,
    retry: () => void query.refetch(),
  }
}

export function useReviewDetail(id: string | undefined) {
  const app = useApp()
  const connected = useSyncExternalStore(subscribeToConnection, online)
  const live = Boolean(app.isAuthenticated && app.preferredLanguage && !app.demoMode)
  const query = useQuery({
    ...readOptions,
    queryKey: ['review-detail', app.currentUser?.id, app.reviewRevision, app.preferredLanguage, id],
    enabled: live && Boolean(id),
    queryFn: () => app.loadReviewDetail(id!, app.preferredLanguage!),
  })
  const cached = app.reviews.find(row => row.id === id && (!live || !row.replyDraftLanguage || row.replyDraftLanguage === app.preferredLanguage))
  return {
    review: query.data === null ? undefined : cached ?? query.data,
    busy: live && (query.isPending || query.isFetching),
    failed: live && query.isError,
    canEdit: !live || (query.isSuccess && !query.isFetching && connected),
    retry: () => void query.refetch(),
  }
}
