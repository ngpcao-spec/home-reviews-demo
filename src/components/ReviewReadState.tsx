import { useI18n } from '../i18n'
import { CardSkeleton } from './ui/Loading'

export function ReviewReadState({ loading, retry }: { loading?: boolean; retry: () => void }) {
  const { language } = useI18n()
  const fr = language === 'fr'
  if (loading) return <CardSkeleton count={1} />
  return <div className="card" role="status">
    <p>{fr ? 'Impossible de charger les avis. Vérifiez votre connexion.' : 'Không thể tải đánh giá. Vui lòng kiểm tra kết nối.'}</p>
    <button type="button" className="secondary-button" onClick={retry}>{fr ? 'Réessayer' : 'Thử lại'}</button>
  </div>
}
