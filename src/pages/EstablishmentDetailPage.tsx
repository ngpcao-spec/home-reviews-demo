import { ExternalLink, MapPin, Trash2 } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { useCallback, useState } from 'react'
import { useApp } from '../app/AppContext'
import { ReviewRow } from '../components/reviews/ReviewRow'
import { EstablishmentAvatar } from '../components/ui/EstablishmentAvatar'
import { PageHeader } from '../components/ui/PageHeader'
import { Stars } from '../components/ui/Stars'
import { SyncBadge } from '../components/ui/StatusBadge'
import { fullDate, timeUntil } from '../lib/format'
import { useReviewFeed } from '../lib/use-review-reads'
import { ReviewReadState } from '../components/ReviewReadState'
import { useI18n } from '../i18n'
import {RetainedCorpusInfo} from '../components/RetainedCorpusInfo'
import { ReviewCollectionAlert } from '../components/ReviewCollectionAlert'
import { ReviewReloadPanel } from '../components/ReviewReloadPanel'
import { RainminerMenuPanel } from '../components/RainminerMenuPanel'
import { RestaurantDishes } from '../components/RestaurantDishes'

export function EstablishmentDetailPage() {
  const { id } = useParams(); const navigate = useNavigate()
  const { establishments, removeEstablishment, currentUser, demoMode } = useApp()
  const { messages } = useI18n()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const dishScope = `${currentUser.id}:${id}`
  const [menu, setMenu] = useState<{scope: string; version: string}>()
  const menuAvailable = useCallback((version: string) => {
    setMenu(current => current?.scope === dishScope && current.version === version ? current : {scope: dishScope, version})
  }, [dishScope])
  const establishment = establishments.find((item) => item.id === id)
  const recent = useReviewFeed({ kind: 'negative', status: 'all', establishmentId: id }, Boolean(establishment))
  if (!establishment) return <><PageHeader title={messages.reviews.establishment} back/><div className="empty-state"><h2>{messages.establishment.notFound}</h2><button className="secondary-button" onClick={() => navigate('/etablissements')}>{messages.common.back}</button></div></>
  const confirmRemoval = async () => {
    setDeleting(true)
    setDeleteError('')
    try {
      await removeEstablishment(establishment.id)
      navigate('/etablissements')
    } catch {
      setDeleteError(messages.establishment.deleteFailed)
      setDeleting(false)
    }
  }
  return <><PageHeader title={establishment.name} back />
    <section className="est-detail-hero card"><div className="est-detail-cover"><EstablishmentAvatar id={establishment.id} name={establishment.name} photoUrl={establishment.photoUrl} large/></div><div className="est-detail-copy"><h2>{establishment.name}</h2>{!demoMode && currentUser.id && <RestaurantDishes key={dishScope} establishmentId={establishment.id} menuVersion={menu?.scope === dishScope ? menu.version : undefined}/>}<div className="rating-line"><strong>{establishment.currentRating.toFixed(1)}</strong><Stars rating={Math.round(establishment.currentRating)}/><span>{establishment.currentReviewCount} avis</span></div><p><MapPin size={15}/>{establishment.address}, {establishment.city}</p></div></section>
    <RetainedCorpusInfo establishmentId={establishment.id}/>
    <ReviewCollectionAlert establishment={establishment}/>
    <ReviewReloadPanel establishment={establishment}/>
    {!demoMode && currentUser.id && <RainminerMenuPanel key={dishScope} establishmentId={establishment.id} userId={currentUser.id} onMenuAvailable={menuAvailable}/>}
    <section className="sync-panel card"><div><strong>{messages.establishment.monitoringActive}</strong><SyncBadge status={establishment.syncStatus}/></div><div className="sync-timings"><p>{messages.establishment.lastCheck}<br/><strong>{fullDate(establishment.lastSyncedAt)}</strong></p><p>{messages.establishment.nextCheck}<br/><strong>{establishment.syncStatus !== 'error' && establishment.nextSyncAt ? timeUntil(establishment.nextSyncAt) : messages.establishment.notScheduled}</strong></p></div><div className="button-row"><a className="secondary-button full-width" href={establishment.googleMapsUrl} target="_blank" rel="noreferrer"><ExternalLink size={17}/>Google Maps</a></div></section>
    <div className="section-heading"><h2>{messages.establishment.recentNegative}</h2><button className="text-button" onClick={() => navigate(`/avis?etablissement=${id}&statut=all`)}>{messages.common.viewAll}</button></div>
    {recent.loading || recent.failed ? <ReviewReadState loading={recent.loading} retry={recent.retry}/> : recent.rows.map((review) => <ReviewRow key={review.id} review={review}/>)}
    <button className="danger-button full-width" onClick={() => setConfirmDelete(true)}><Trash2 size={17}/>{messages.establishment.delete}</button>
    {confirmDelete && <div className="modal-backdrop" role="presentation"><div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-title"><h2 id="delete-title">{messages.establishment.deleteTitle}</h2><p>{messages.establishment.deleteBody}</p>{deleteError && <p className="field-error" role="alert">{deleteError}</p>}<div className="button-row"><button className="secondary-button" disabled={deleting} onClick={() => setConfirmDelete(false)}>{messages.common.cancel}</button><button className="danger-button" disabled={deleting} onClick={() => void confirmRemoval()}>{deleting ? messages.common.deleting : messages.common.delete}</button></div></div></div>}
  </>
}
