/**
 * HeartARPage — the Interactive Human Heart AR screen. Mobile-first, full-screen.
 * Preview mode (no camera) and AR mode (MindAR image tracking) share one UI.
 * States handled (spec §8): start screen, loading with GLB progress, point-at-
 * the-picture hint, camera refused (offer preview), missing GLB / missing target
 * (say which), and tracking active. Shows the required model credit line (§9).
 *
 * The heavy engine lives in HeartEngine; this component only renders HTML and
 * forwards events through useHeartAR.
 *
 * Author: Tayab (layout) · Muhammad Hashir Javed (wiring)
 */
import { Link } from 'react-router-dom'
import { useHeartAR } from './hooks/useHeartAR.js'
import HeartToolbar from './components/HeartToolbar.jsx'
import HeartInfoSheet from './components/HeartInfoSheet.jsx'
import HeartLabels from './components/HeartLabels.jsx'
import './heart-ar.css'

const CREDIT =
  'Heart model adapted from BodyParts3D, (c) The Database Center for Life Science, licensed under CC Attribution-Share Alike 2.1 Japan.'
const CREDIT_URL = 'https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en'

export default function HeartARPage() {
  const ar = useHeartAR()
  const { containerRef, labelStore, phase, mode, status, statusDetail, progress, tracking, selected, controls, actions, worldAR, xrPlaced } = ar
  const ready = status === 'ready-preview' || status === 'ready-ar' || status === 'ready-xr'

  return (
    <div className={'har' + (mode === 'xr' ? ' har--xr' : '')}>
      {/* Stage: MindAR injects its own video+canvas here in AR; the preview
          renderer appends its canvas here. Always present so refs are ready. */}
      <div className="har__stage" ref={containerRef} />

      {ready && mode !== 'xr' && controls.labelsOn && (
        <HeartLabels store={labelStore} selectedName={selected?.name} onSelect={actions.selectName} />
      )}

      {/* Top bar. */}
      <div className="har__top">
        <Link to="/education" className="har__back">‹ Education</Link>
        <div className="har__top-right">
          {ready && mode === 'ar' && (
            <span className="har__pill">
              {controls.kept ? '📌 On screen' : tracking ? '● Tracking' : 'Point at the picture'}
            </span>
          )}
          {ready && mode === 'preview' && <span className="har__pill">Preview</span>}
          {ready && mode === 'xr' && (
            <span className="har__pill">{xrPlaced ? '● In your room' : 'Find the floor'}</span>
          )}
          {ready && mode === 'xr' && (
            <button type="button" className="har__about-btn" onClick={actions.exitXR}>Exit AR</button>
          )}
          <button type="button" className="har__about-btn" onClick={actions.toggleAbout}>About model</button>
        </div>
      </div>

      {/* Intro / start screen. */}
      {phase === 'intro' && (
        <div className="har__intro">
          <span className="har__eyebrow">Education · AR Learning</span>
          <h1>Interactive Human Heart</h1>
          <p>
            Bring a beating 3D heart to life — watch it beat, follow the blood flow, pull it
            apart, cut it open and tap any part to learn what it does. Choose how you want to view it:
          </p>
          <div className="har__modes">
            {worldAR && (
              <button className="har__mode" type="button" onClick={ar.startWorldAR}>
                <span className="har__mode-title">Place in my room</span>
                <span className="har__mode-sub">Drop it on the floor or a table and walk all the way around it — no printout needed. Pinch to resize.</span>
              </button>
            )}
            <button className="har__mode" type="button" onClick={ar.startScanning}>
              <span className="har__mode-title">Scan a printed figure</span>
              <span className="har__mode-sub">Point your camera at the printed heart picture to bring it to life on the page.</span>
            </button>
            <button className="har__mode har__mode--ghost" type="button" onClick={ar.startPreview}>
              <span className="har__mode-title">Preview without camera</span>
              <span className="har__mode-sub">Just explore the 3D heart on screen — no camera.</span>
            </button>
          </div>
          <p className="har__hint">
            {worldAR === false
              ? 'In-room AR isn’t available on this browser (iPhone Safari has no WebXR), so use the printed figure or preview. Camera access is requested only when you start.'
              : 'Camera access is requested only when you start. On a phone, open this page over HTTPS.'}
          </p>
        </div>
      )}

      {/* Loading the GLB. */}
      {status === 'loading' && (
        <div className="har__overlay">
          <div className="har__spinner" />
          <p>Loading the 3D heart… {Math.round(progress * 100)}%</p>
        </div>
      )}

      {/* Camera refused / error → offer preview. */}
      {(status === 'camera-denied' || status === 'camera-error') && (
        <div className="har__overlay har__overlay--card">
          <h2>{status === 'camera-denied' ? 'Camera access needed' : 'Couldn’t start the camera'}</h2>
          <p>
            {status === 'camera-denied'
              ? 'AR tracking uses your camera. Allow camera access and try again, or explore the heart without the camera.'
              : statusDetail || 'Your device may not support the camera or WebGL features required.'}
          </p>
          <div className="har__cta-row">
            <button className="har__start" type="button" onClick={actions.switchToPreview}>Preview without camera</button>
            <button className="har__start har__start--ghost" type="button" onClick={() => window.location.reload()}>Try again</button>
          </div>
        </div>
      )}

      {/* WebXR world placement failed → offer the printed-figure mode / preview. */}
      {(status === 'xr-denied' || status === 'xr-error') && (
        <div className="har__overlay har__overlay--card">
          <h2>{status === 'xr-denied' ? 'Camera access needed' : 'Couldn’t start in-room AR'}</h2>
          <p>
            {status === 'xr-denied'
              ? 'In-room AR uses your camera. Allow camera access and try again, or explore the heart without the camera.'
              : (statusDetail || 'Your device may not support in-room AR.') + ' You can use the printed-figure mode or explore without the camera.'}
          </p>
          <div className="har__cta-row">
            <button className="har__start" type="button" onClick={ar.startScanning}>Use printed figure</button>
            <button className="har__start har__start--ghost" type="button" onClick={actions.switchToPreview}>Preview without camera</button>
          </div>
        </div>
      )}

      {/* Missing compiled target → say which file, offer preview. */}
      {status === 'target-missing' && (
        <div className="har__overlay har__overlay--card">
          <h2>Heart picture target not found</h2>
          <p>
            The compiled MindAR target <code>public/ar-targets/targets.mind</code> is missing, so
            the camera can’t recognise the printed figure yet. You can still explore the heart
            without the camera.
          </p>
          <div className="har__cta-row">
            <button className="har__start" type="button" onClick={actions.switchToPreview}>Preview without camera</button>
            <Link to="/education" className="har__start har__start--ghost">Back</Link>
          </div>
        </div>
      )}

      {/* Missing GLB → fatal, report clearly (spec §8/§15). */}
      {status === 'asset-missing' && (
        <div className="har__overlay har__overlay--card">
          <h2>Heart model not found</h2>
          <p>The 3D model <code>public/models/heart.glb</code> is missing or could not be read. Add it and reopen this page.</p>
          {statusDetail && <p className="har__detail">{statusDetail}</p>}
          <Link to="/education" className="har__start">Back to Education</Link>
        </div>
      )}

      {/* World-AR: "point at the floor, tap to place" hint. */}
      {ready && mode === 'xr' && !xrPlaced && (
        <div className="har__xr-hint">
          <div className="har__xr-reticle-dot" />
          <p>Point at the floor until a ring appears, then <strong>tap to place</strong> the heart.</p>
        </div>
      )}

      {/* World-AR: resize / move controls once the heart is placed. */}
      {ready && mode === 'xr' && xrPlaced && (
        <div className="har__xr-controls">
          <button type="button" onClick={actions.xrShrink} aria-label="Shrink">－</button>
          <button type="button" onClick={actions.xrEnlarge} aria-label="Enlarge">＋</button>
          <button type="button" className="har__xr-move" onClick={actions.xrMove}>Move</button>
        </div>
      )}

      {/* Controls + info sheet when the heart is on screen. */}
      {ready && <HeartToolbar controls={controls} actions={actions} mode={mode} />}
      {ready && mode !== 'xr' && <HeartInfoSheet info={selected} onClose={actions.closeInfo} />}

      {/* About / credits (license requirement — §9). */}
      {ar.showAbout && (
        <div className="har__overlay har__overlay--card har__about" onClick={actions.toggleAbout}>
          <div className="har__about-inner" onClick={(ev) => ev.stopPropagation()}>
            <h2>About this model</h2>
            <p>{CREDIT}</p>
            <a href={CREDIT_URL} target="_blank" rel="noopener noreferrer">View the licence →</a>
            <button className="har__start har__start--ghost" type="button" onClick={actions.toggleAbout}>Close</button>
          </div>
        </div>
      )}
    </div>
  )
}
