/**
 * Try-on mode switcher — ported from the reference try-on-client. Next's
 * `dynamic(..., { ssr:false })` becomes React.lazy + Suspense: both modes touch
 * the camera immediately and must only mount in the browser, which in a Vite SPA
 * they already do, so lazy loading here is just code-splitting the heavy
 * MediaPipe/Three bundles.
 * Author: Muhammad Hashir Javed (ported)
 */
import { Suspense, lazy, useState } from 'react'
import { BODY_TYPES, FACE_TYPES } from './types.ts'
import './tryon.css'

const FaceTryOn = lazy(() => import('./face-tryon.tsx'))
const BodyTryOn = lazy(() => import('./body-tryon.tsx'))

const Loading = () => (
  <div className="tryon-loading">
    <p>Starting try-on…</p>
  </div>
)

export default function TryOnClient({ products, hmrEnabled = false }) {
  const [mode, setMode] = useState('face')
  const face = products.filter((p) => FACE_TYPES.includes(p.type))
  const body = products.filter((p) => BODY_TYPES.includes(p.type))

  const tab = (m, label) => (
    <button
      type="button"
      onClick={() => setMode(m)}
      aria-pressed={mode === m}
      className={`tryon-tab ${mode === m ? 'is-on' : ''}`}
    >
      {label}
    </button>
  )

  return (
    <div className="tryon-shell">
      <div className="tryon-intro">
        <h1>Virtual try-on</h1>
        <p>Let a customer try products on themselves, live, in the browser — no app to install.</p>
      </div>

      <div className="tryon-tabs">
        {tab('face', 'Face · glasses & jewellery')}
        {tab('body', 'Body · shoes & clothes')}
      </div>

      <Suspense fallback={<Loading />}>
        {mode === 'face' ? (
          <FaceTryOn key="face" products={face} />
        ) : (
          <BodyTryOn key="body" products={body} hmrEnabled={hmrEnabled} />
        )}
      </Suspense>
    </div>
  )
}
