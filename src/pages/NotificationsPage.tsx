import { Bell, CheckCheck, Star } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../app/AppContext'
import { EmptyState } from '../components/ui/Loading'
import { PageHeader } from '../components/ui/PageHeader'
import { relativeTime } from '../lib/format'
import { useI18n } from '../i18n'
import { useNotificationReviewPreviews } from '../lib/use-review-reads'
import {ReviewDisplayText} from '../components/reviews/ReviewDisplayText'

export function NotificationsPage() {
  const { notifications, establishments, markNotificationRead, markAllNotificationsRead } = useApp()
  const reviewIds = [...new Set(notifications.flatMap(item => item.reviewId ? [item.reviewId] : []))].sort()
  const reviews = useNotificationReviewPreviews(reviewIds)
  const navigate = useNavigate()
  const { messages } = useI18n()
  const sorted = [...notifications].sort((a, b) => Number(Boolean(a.readAt)) - Number(Boolean(b.readAt))
    || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

  const openNotification = (notificationId: string, reviewId?: string, establishmentId?: string) => {
    void markNotificationRead(notificationId)
    if (reviewId) navigate(`/avis/${reviewId}`)
    else if (establishmentId) navigate(`/etablissements/${establishmentId}`)
  }

  return <>
    <PageHeader
      title={messages.notifications.title}
      back
      action={<button className="icon-button" onClick={() => void markAllNotificationsRead()} aria-label={messages.notifications.markAll}><CheckCheck /></button>}
    />
    {sorted.length ? <div className="notification-list">{sorted.map((item) => {
      const review = reviews.find((entry) => entry.id === item.reviewId)
      const establishment = establishments.find((entry) => entry.id === item.establishmentId)
      return <button
        key={item.id}
        className={`notification-item card ${item.readAt ? 'read' : ''}`}
        onClick={() => openNotification(item.id, item.reviewId, item.establishmentId)}
      >
        <span className={`notification-severity ${item.severity}`}><Bell size={18} /></span>
        <span>
          <strong>{item.type === 'initial_import_completed' ? item.title : establishment?.name ?? item.title}</strong>
          {review && <span className="notification-meta"><Star size={13} fill="currentColor" /> {review.rating}★ · {relativeTime(review.hasGooglePublicationDate === false ? item.createdAt : review.publishedAt || item.createdAt)}</span>}
          {review&&(review.originalText??review.reviewText).trim()?<ReviewDisplayText review={review} toggle={false}/>:<p>{item.body}</p>}
          {!review && <small>{relativeTime(item.createdAt)}</small>}
        </span>
        {!item.readAt && <i aria-label={messages.notifications.unread} />}
      </button>
    })}</div> : <EmptyState icon={<Bell />} title={messages.notifications.none} body={messages.notifications.noneBody} />}
  </>
}
