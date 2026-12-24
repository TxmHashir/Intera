/**
 * SkeletonARPage — the Interactive Human Skeleton AR screen. Mobile-first,
 * full-screen. Shares the heart viewer's three modes and start/loading/error
 * states (reusing its `har` styling) and adds the skeleton's joints, pull-apart,
 * focus, labels/tap and "find the bone" quiz. Shows the required BodyParts3D
 * credit line (CREDITS.txt / spec §Credit line).
 *
 * The heavy engine lives in SkeletonEngine; this component only renders HTML and
 * forwards events through useSkeletonAR.
 *
 * Author: Tayab (layout) · Muhammad Hashir Javed (wiring)
 */
import { Link } from 'react-router-dom'
import { useSkeletonAR } from './hooks/useSkeletonAR.js'
import SkeletonToolbar from './components/SkeletonToolbar.jsx'
import SkeletonInfoSheet from './components/SkeletonInfoSheet.jsx'
import SkeletonLabels from './components/SkeletonLabels.jsx'
import QuizPanel from './components/QuizPanel.jsx'
import '../heart-ar/heart-ar.css'
import './skeleton-ar.css'

const CREDIT =
  'Skeleton model adapted from BodyParts3D, (c) The Database Center for Life Science, licensed under CC Attribution-Share Alike 2.1 Japan.'
const CREDIT_URL = 'https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en'

export default function SkeletonARPage() {
  const ar = useSkeletonAR()
  const {
    containerRef, labelStore, phase, mode, status, statusDetail, progress, tracking,
    selected, joint, activeJoint, controls, actions, worldAR, xrPlaced, quiz,
  } = ar
  const ready = status === 'ready-preview' || status === 'ready-ar' || status === 'ready-xr'
  const quizActive = !!quiz
  const sheetInfo = joint || selected

  return (
    <div className={'har har--skeleton' + (mode === 'xr' ? ' har--xr' : '')}>
      <div className="har__stage" ref={containerRef} />

      {ready && mode !== 'xr' && controls.labelsOn && !quizActive && (
        <SkeletonLabels store={labelStore} selectedName={selected?.name} onSelect={actions.selectName} />
      )}

      {/* Top bar. */}
      <div className="har__top">
        <Link to="/education" className="har__back">‹ Education</Link>
        <div className="har__top-right">
          {ready && mode === 'ar' && (
            <span className="har__pill">{tracking ? '● Tracking' : 'Point at the picture'}</span>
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
          <h1>Interactive Human Skeleton</h1>
          <p>
            Explore all 206 bones as one 3D figure — move each joint, pull the skeleton apart,
            focus on a region, tap any bone to learn its name, and test yourself with a quiz.
            Choose how you want to view it:
          </p>
          <div className="har__modes">
            {worldAR && (
              <button className="har__mode" type="button" onClick={ar.startWorldAR}>
                <span className="har__mode-title">Place in my room</span>
                <span className="har__mode-sub">Stand the skeleton on the floor and walk all the way around it — no printout needed. Pinch to resize.</span>
              </button>
            )}
            <button className="har__mode" type="button" onClick={ar.startScanning}>
              <span className="har__mode-title">Scan a printed figure</span>
              <span className="har__mode-sub">Point your camera at the printed skeleton picture to stand it up on the page.</span>
            </button>
            <button className="har__mode har__mode--ghost" type="button" onClick={ar.startPreview}>
              <span className="har__mode-title">Preview without camera</span>
              <span className="har__mode-sub">Just explore the 3D skeleton on screen — no camera.</span>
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
          <p>Loading the 3D skeleton… {Math.round(progress * 100)}%</p>
        </div>
      )}

      {/* Camera refused / error → offer preview. */}
      {(status === 'camera-denied' || status === 'camera-error') && (
        <div className="har__overlay har__overlay--card">
          <h2>{status === 'camera-denied' ? 'Camera access needed' : 'Couldn’t start the camera'}</h2>
          <p>
            {status === 'camera-denied'
              ? 'AR tracking uses your camera. Allow camera access and try again, or explore the skeleton without the camera.'
              : statusDetail || 'Your device may not support the camera or WebGL features required.'}
          </p>
          <div className="har__cta-row">
            <button className="har__start" type="button" onClick={actions.switchToPreview}>Preview without camera</button>
            <button className="har__start har__start--ghost" type="button" onClick={() => window.location.reload()}>Try again</button>
          </div>
        </div>
      )}

      {/* WebXR world placement failed → offer printed-figure / preview. */}
      {(status === 'xr-denied' || status === 'xr-error') && (
        <div className="har__overlay har__overlay--card">
          <h2>{status === 'xr-denied' ? 'Camera access needed' : 'Couldn’t start in-room AR'}</h2>
          <p>
            {status === 'xr-denied'
              ? 'In-room AR uses your camera. Allow camera access and try again, or explore the skeleton without the camera.'
              : (statusDetail || 'Your device may not support in-room AR.') + ' You can use the printed-figure mode or explore without the camera.'}
          </p>
          <div className="har__cta-row">
            <button className="har__start" type="button" onClick={ar.startScanning}>Use printed figure</button>
            <button className="har__start har__start--ghost" type="button" onClick={actions.switchToPreview}>Preview without camera</button>
          </div>
        </div>
      )}

      {/* Missing compiled target. */}
      {status === 'target-missing' && (
        <div className="har__overlay har__overlay--card">
          <h2>Skeleton picture target not found</h2>
          <p>
            The compiled MindAR target <code>public/ar-targets/targets.mind</code> is missing, so
            the camera can’t recognise the printed figure yet. You can still explore the skeleton
            without the camera.
          </p>
          <div className="har__cta-row">
            <button className="har__start" type="button" onClick={actions.switchToPreview}>Preview without camera</button>
            <Link to="/education" className="har__start har__start--ghost">Back</Link>
          </div>
        </div>
      )}

      {/* Missing GLB → fatal. */}
      {status === 'asset-missing' && (
        <div className="har__overlay har__overlay--card">
          <h2>Skeleton model not found</h2>
          <p>The 3D model <code>public/models/skeleton.glb</code> is missing or could not be read. Add it and reopen this page.</p>
          {statusDetail && <p className="har__detail">{statusDetail}</p>}
          <Link to="/education" className="har__start">Back to Education</Link>
        </div>
      )}

      {/* World-AR: point-at-floor hint + placed controls. */}
      {ready && mode === 'xr' && !xrPlaced && (
        <div className="har__xr-hint">
          <div className="har__xr-reticle-dot" />
          <p>Point at the floor until a ring appears, then <strong>tap to place</strong> the skeleton.</p>
        </div>
      )}
      {ready && mode === 'xr' && xrPlaced && (
        <div className="har__xr-controls">
          <button type="button" onClick={actions.xrShrink} aria-label="Shrink">－</button>
          <button type="button" onClick={actions.xrEnlarge} aria-label="Enlarge">＋</button>
          <button type="button" className="har__xr-move" onClick={actions.xrMove}>Move</button>
        </div>
      )}

      {/* Controls / quiz / info sheet when on screen (not in world mode). */}
      {ready && mode !== 'xr' && !quizActive && (
        <SkeletonToolbar controls={controls} actions={actions} activeJoint={activeJoint} />
      )}
      {ready && mode !== 'xr' && <QuizPanel quiz={quiz} actions={actions} />}
      {ready && mode !== 'xr' && !quizActive && (
        <SkeletonInfoSheet info={sheetInfo} onClose={actions.closeInfo} />
      )}

      {/* About / credits (license requirement). */}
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
