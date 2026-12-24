/**
 * /v/:code — the public, no-account AR viewing page a customer reaches by
 * scanning a QR or typing a code. Resolves the code via GET /api/view/:code,
 * then drops the product into the room with model-viewer (web AR on Android,
 * Quick Look on iOS). Ported from the reference's ar-viewer + expired-screen.
 * Author: Muhammad Hashir Javed
 */
import { useEffect, useRef, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { viewApi, sessionApi } from '../api/endpoints.js'
import './View.css'

const MODEL_VIEWER_SRC = 'https://ajax.googleapis.com/ajax/libs/model-viewer/4.0.0/model-viewer.min.js'
const LOAD_DEADLINE_MS = 45_000

let modelViewerLoader = null
function loadModelViewer() {
  if (window.customElements?.get('model-viewer')) return Promise.resolve()
  if (modelViewerLoader) return modelViewerLoader
  modelViewerLoader = new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.type = 'module'
    s.src = MODEL_VIEWER_SRC
    s.onload = resolve
    s.onerror = reject
    document.head.appendChild(s)
  })
  return modelViewerLoader
}

function timeLeft(expiresAt) {
  if (!expiresAt) return null
  const ms = new Date(expiresAt).getTime() - Date.now()
  if (ms <= 0) return null
  const days = Math.floor(ms / 86_400_000)
  if (days >= 1) return `${days} ${days === 1 ? 'day' : 'days'} left`
  const hours = Math.max(1, Math.floor(ms / 3_600_000))
  return `${hours} ${hours === 1 ? 'hour' : 'hours'} left`
}

const REASON_COPY = {
  not_found: { title: 'This link is not valid', body: 'Double-check the code, or ask the shop for a fresh one.' },
  expired: { title: 'This link has expired', body: 'The viewing window has closed.' },
  revoked: { title: 'This link was turned off', body: 'The shop has ended access for this link.' },
  cleared: { title: 'This table has been cleared', body: 'Ask a staff member to start a new session.' },
  missing_target: { title: 'This product is unavailable', body: 'The item behind this link is no longer available.' },
  unsupported_policy: { title: 'This link cannot be opened', body: 'Please ask the shop for a new link.' },
}

export default function View() {
  const { code } = useParams()
  const [state, setState] = useState({ phase: 'loading' }) // loading | ok | invalid | error

  useEffect(() => {
    let alive = true
    setState({ phase: 'loading' })
    viewApi.byCode(code)
      .then((data) => { if (alive) setState({ phase: data.valid ? 'ok' : 'invalid', data }) })
      .catch(() => { if (alive) setState({ phase: 'error' }) })
    return () => { alive = false }
  }, [code])

  if (state.phase === 'loading') {
    return <div className="view view--msg"><p>Opening…</p></div>
  }
  if (state.phase === 'error') {
    return (
      <div className="view view--msg">
        <h1>Something went wrong</h1>
        <p>We couldn’t reach the server. Check your connection and try again.</p>
      </div>
    )
  }
  if (state.phase === 'invalid') {
    return <ExpiredScreen code={code} reason={state.data.reason} renewable={state.data.renewable} />
  }
  return <ArViewer code={code} data={state.data} />
}

function ExpiredScreen({ code, reason, renewable }) {
  const copy = REASON_COPY[reason] || REASON_COPY.not_found
  const [renewing, setRenewing] = useState(false)
  const [renewed, setRenewed] = useState(false)
  const [error, setError] = useState('')

  const renew = async () => {
    setRenewing(true); setError('')
    try {
      await sessionApi.renew(code)
      setRenewed(true)
      setTimeout(() => window.location.reload(), 600)
    } catch {
      setError('That link cannot be renewed. Ask the shop for a new one.')
      setRenewing(false)
    }
  }

  return (
    <div className="view view--msg">
      <div className="view__expired card shake">
        <h1>{copy.title}</h1>
        <p>{copy.body}</p>
        {renewable && !renewed && (
          <button className="btn btn--primary" onClick={renew} disabled={renewing}>
            {renewing ? 'Getting access…' : 'Get a new viewing window'}
          </button>
        )}
        {renewed && <p className="view__ok">Access restored — reloading…</p>}
        {error && <p className="field-error">{error}</p>}
        <Link to="/access" className="view__link">Have a different code?</Link>
      </div>
    </div>
  )
}

function ArViewer({ code, data }) {
  const { product, shop, modelUrl, iosModelUrl, expiresAt, renewable } = data
  const viewerRef = useRef(null)
  const [viewerState, setViewerState] = useState('loading') // loading | ready | failed
  const [progress, setProgress] = useState(0)
  const [qr, setQr] = useState(null)
  const [copied, setCopied] = useState(false)

  // This full-screen AR view owns all touch gestures (model-viewer rotates/zooms
  // the model). Stop mobile browsers from pinch-/double-tap-zooming the page on
  // top of that — scoped to this page, restored on leave so the rest of the app
  // keeps normal zoom.
  useEffect(() => {
    const meta = document.querySelector('meta[name="viewport"]')
    const prev = meta?.getAttribute('content')
    meta?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no')
    return () => { if (meta && prev != null) meta.setAttribute('content', prev) }
  }, [])

  // Load the model-viewer web component on demand.
  useEffect(() => {
    let alive = true
    loadModelViewer()
      .then(() => { if (alive && viewerRef.current && viewerRef.current.modelIsVisible) setViewerState('ready') })
      .catch(() => { if (alive) setViewerState('failed') })
    const deadline = setTimeout(() => {
      if (alive) setViewerState((s) => (s === 'loading' ? 'failed' : s))
    }, LOAD_DEADLINE_MS)
    return () => { alive = false; clearTimeout(deadline) }
  }, [])

  // Wire model-viewer events via the ref (progress / load / error).
  useEffect(() => {
    const el = viewerRef.current
    if (!el) return
    const onProgress = (e) => setProgress(Math.round((e.detail?.totalProgress ?? 0) * 100))
    const onLoad = () => setViewerState('ready')
    const onError = () => setViewerState('failed')
    el.addEventListener('progress', onProgress)
    el.addEventListener('load', onLoad)
    el.addEventListener('error', onError)
    return () => {
      el.removeEventListener('progress', onProgress)
      el.removeEventListener('load', onLoad)
      el.removeEventListener('error', onError)
    }
  }, [viewerState === 'failed'])

  // QR of the current URL so a customer on a laptop can hop to their phone for AR.
  useEffect(() => {
    QRCode.toDataURL(window.location.href, { width: 512, margin: 2, color: { dark: '#18181b', light: '#f8f7f4' } })
      .then(setQr).catch(() => setQr(null))
  }, [])

  const resetView = () => {
    const v = viewerRef.current
    if (!v) return
    v.cameraOrbit = 'auto auto auto'
    v.cameraTarget = 'auto auto auto'
    v.fieldOfView = 'auto'
    v.jumpCameraToGoal?.()
  }

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* ignore */ }
  }

  const left = timeLeft(expiresAt)

  return (
    <div className="view">
      <div className="view__stage">
        {/* model-viewer is a custom element; React 19 forwards these attributes. */}
        <model-viewer
          ref={viewerRef}
          src={modelUrl}
          ios-src={iosModelUrl || undefined}
          alt={product.name}
          camera-controls=""
          touch-action="none"
          interaction-prompt="none"
          ar=""
          ar-modes="scene-viewer quick-look"
          ar-scale="fixed"
          shadow-intensity="1"
          exposure="1"
          environment-image="neutral"
          poster={product.thumbnailUrl || undefined}
          style={{ width: '100%', height: '100%', background: 'transparent' }}
          onDoubleClick={resetView}
        >
          <button slot="ar-button" className="view__ar-btn btn btn--accent">View in your room</button>
        </model-viewer>

        {viewerState === 'loading' && (
          <div className="view__overlay">
            <div className="view__spinner" />
            <p>Loading {product.name}… {progress > 0 ? `${progress}%` : ''}</p>
          </div>
        )}
        {viewerState === 'failed' && (
          <div className="view__overlay">
            <p>This model is taking too long or failed to load.</p>
            <button className="btn btn--ghost btn--sm" onClick={() => window.location.reload()}>Try again</button>
          </div>
        )}
      </div>

      <aside className="view__panel">
        <span className="eyebrow">{shop.name}</span>
        <h1>{product.name}</h1>
        {product.dimensions && <p className="view__dims">{product.dimensions}</p>}
        <p className="view__hint">On a phone, tap <strong>View in your room</strong> to place it full-size in AR. On a laptop, drag to orbit; double-click to recenter.</p>

        {qr && (
          <div className="view__qr">
            <img src={qr} alt="Scan to open on your phone" width={120} height={120} />
            <span>Scan to open on your phone for AR</span>
          </div>
        )}

        <div className="view__meta">
          {left && <span className="view__badge">{left}</span>}
          {shop.contact && <span className="view__contact">{shop.contact}</span>}
        </div>

        <div className="view__actions">
          <button className="btn btn--ghost btn--sm" onClick={copyLink}>{copied ? 'Copied ✓' : 'Copy link'}</button>
          {renewable && (
            <button className="btn btn--ghost btn--sm" onClick={async () => { try { await sessionApi.renew(code); window.location.reload() } catch { /* ignore */ } }}>
              Extend window
            </button>
          )}
        </div>
      </aside>
    </div>
  )
}
