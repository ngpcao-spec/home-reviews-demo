import { Store } from 'lucide-react'
import { EstablishmentPhoto } from './EstablishmentPhoto'

const gradients = ['violet', 'coral', 'blue', 'mint']
export function EstablishmentAvatar({ name, id, large = false, photoUrl }: { name: string; id: string; large?: boolean; photoUrl?: string }) {
  const index = [...id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % gradients.length
  const size = large ? ' large' : ''
  const fallback = <div className={`est-avatar placeholder ${gradients[index]}${size}`} aria-label={name}><Store /></div>
  return <EstablishmentPhoto establishmentId={id} photoUrl={photoUrl} className={`est-avatar${size}`} fallback={fallback} />
}
