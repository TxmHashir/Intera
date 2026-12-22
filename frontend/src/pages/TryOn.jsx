/**
 * Virtual try-on page — ported from the reference app's try-on.
 * The Next server component fetched wearables + the BODY_SCAN_URL flag at
 * request time; here the SPA loads both from the API, maps the shop's wearables
 * into the shape the try-on engine consumes, and hands them to TryOnClient.
 * Empty catalogue → the engine shows built-in samples so the page demonstrates
 * itself.
 * Author: Muhammad Hashir Javed (ported)
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import TryOnClient from '../tryon/try-on-client.jsx'
import { wearableApi, bodyScanApi } from '../api/endpoints.js'

export default function TryOn() {
  const [products, setProducts] = useState(null)
  const [hmrEnabled, setHmrEnabled] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [{ wearables }, cap] = await Promise.all([
          wearableApi.list(),
          bodyScanApi.capability().catch(() => ({ enabled: false })),
        ])
        if (cancelled) return
        // Only items whose asset upload has landed are usable; drafts without a
        // file are skipped. dbId marks them persistable so calibration saves back.
        const mapped = wearables
          .filter((w) => w.assetPath && w.assetUrl)
          .map((w) => ({
            id: w.id,
            dbId: w.id,
            name: w.name,
            type: w.type,
            assetUrl: w.assetUrl,
            scale: w.scale,
            offset: { x: w.offsetX, y: w.offsetY },
          }))
        setProducts(mapped)
        setHmrEnabled(Boolean(cap?.enabled))
      } catch (ex) {
        if (!cancelled) setError(ex.message || 'Could not load your try-on catalogue.')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  if (error) {
    return (
      <div className="container" style={{ padding: '2.5rem 0' }}>
        <p className="field-error" role="alert">{error}</p>
        <Link to="/dashboard" className="btn btn--ghost btn--sm">← Back to dashboard</Link>
      </div>
    )
  }

  if (products === null) {
    return (
      <div className="container" style={{ padding: '2.5rem 0', color: 'var(--muted)' }}>
        Loading try-on…
      </div>
    )
  }

  return (
    <div className="container" style={{ padding: '2rem 0 4rem' }}>
      <div style={{ marginBottom: '1rem' }}>
        <Link to="/dashboard/wearables" className="btn btn--ghost btn--sm">← Manage try-on products</Link>
      </div>
      <TryOnClient products={products} hmrEnabled={hmrEnabled} />
    </div>
  )
}
