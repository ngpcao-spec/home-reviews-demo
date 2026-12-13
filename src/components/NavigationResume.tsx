import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useApp } from '../app/AppContext'
import { savedRoute, saveRoute } from '../lib/navigation-state'

export function NavigationResume() {
  const { currentUser, establishments } = useApp()
  const location = useLocation(), navigate = useNavigate()
  const initialized = useRef<string | undefined>(undefined)
  useLayoutEffect(() => {
    const userId = currentUser.id
    if (!userId) return
    const route = location.pathname + location.search
    if (initialized.current !== userId) {
      initialized.current = userId
      const saved = savedRoute(userId)
      // Explicit notification links and auth recovery URLs always win.
      if (route === '/' && !location.hash && saved && saved !== '/') {
        const place = saved.match(/^\/etablissements\/([^?]+)/)?.[1]
        if (!place || establishments.some(e => e.id === place)) {
          navigate(saved, { replace: true }); return
        }
      }
    }
    saveRoute(userId, route)
  }, [currentUser.id, establishments, location, navigate])
  return null
}
