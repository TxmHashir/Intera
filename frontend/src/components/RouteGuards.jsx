/**
 * Route guards. RequireAuth bounces signed-out users to /login (remembering
 * where they were headed); RequireShop additionally sends not-yet-onboarded
 * owners to /onboarding. Mirrors the reference's requireUser / requireShop split.
 * Author: Muhammad Hashir Javed
 */
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { shopFeatures } from '../utils/shopKind.js'

function Loading() {
  return <div className="container" style={{ padding: '96px 0', textAlign: 'center', color: 'var(--muted)' }}>Loading…</div>
}

export function RequireAuth({ children }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <Loading />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return children
}

export function RequireShop({ children }) {
  const { user, shop, loading } = useAuth()
  const location = useLocation()
  if (loading) return <Loading />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (!shop) return <Navigate to="/onboarding" replace />
  return children
}

/**
 * RequireFeature — a signed-in owner whose shop kind does not include `feature`
 * (e.g. a furniture shop reaching the apparel try-on pages by URL) is sent back
 * to the dashboard. Keeps route access in step with the gated dashboard links.
 */
export function RequireFeature({ feature, children }) {
  const { user, shop, loading } = useAuth()
  const location = useLocation()
  if (loading) return <Loading />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  if (!shop) return <Navigate to="/onboarding" replace />
  if (!shopFeatures(shop)[feature]) return <Navigate to="/dashboard" replace />
  return children
}
