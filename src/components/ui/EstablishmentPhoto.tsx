import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useApp } from '../../app/AppContext'
import { supabase } from '../../lib/supabase'

type PhotoProps = {
  establishmentId: string
  photoUrl?: string
  className?: string
  loading?: 'eager' | 'lazy'
  fallback: ReactNode
}

type PhotoAttemptProps = Omit<PhotoProps, 'photoUrl'> & { src: string }

const establishmentIdPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
const archivedGooglePhoto = /^https:\/\/(?:lh\d+|gz\d+)\.googleusercontent\.com\/\S+$/

export function EstablishmentPhoto({ photoUrl, ...props }: PhotoProps) {
  if (!photoUrl) return props.fallback
  const src = photoUrl.startsWith('/')
    ? import.meta.env.BASE_URL + photoUrl.replace(/^\/+/, '')
    : photoUrl
  return <PrimaryPhoto key={props.establishmentId + ':' + src} {...props} src={src} />
}

function PrimaryPhoto({ src, className, loading, fallback, establishmentId }: PhotoAttemptProps) {
  const [failed, setFailed] = useState(false)
  if (!failed) {
    return <img src={src} alt="" className={className} loading={loading} onError={() => setFailed(true)} />
  }

  // Place candidates in the add flow and demo fixtures have no saved history.
  if (!supabase || !establishmentIdPattern.test(establishmentId)) return fallback
  return <ArchivedPhoto establishmentId={establishmentId} src={src} className={className} loading={loading} fallback={fallback} />
}

function ArchivedPhoto({ src, className, loading, fallback, establishmentId }: PhotoAttemptProps) {
  const { currentUser, demoMode } = useApp()
  const [failedArchives, setFailedArchives] = useState<string[]>([])
  const enabled = Boolean(supabase && currentUser.id && !demoMode)
  const photos = useQuery({
    queryKey: ['establishment-photo-archive', currentUser.id, establishmentId],
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
    async queryFn({ signal }) {
      if (!supabase) return []
      const { data, error } = await supabase.rpc('archived_establishment_photo_candidates', {
        p_establishment: establishmentId,
      }).abortSignal(signal)
      if (error) throw error
      return Array.isArray(data)
        ? data.filter((url): url is string => typeof url === 'string' && archivedGooglePhoto.test(url))
        : []
    },
  })

  const candidate = enabled ? photos.data?.find(url => url !== src && !failedArchives.includes(url)) : undefined
  if (!candidate) return fallback
  return <img key={candidate} src={candidate} alt="" className={className} loading={loading}
    onError={() => setFailedArchives(previous => [...previous, candidate])} />
}
