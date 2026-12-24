/**
 * GuidedScanModal — photo-to-3D capture with a live, on-screen calibration guide.
 *
 * The owner points their camera at the piece and the overlay walks them around
 * it: "move around to your right", "raise the camera", "lower the camera", one
 * shot at a time, across three circles (eye level, from above, from below) for
 * full coverage. Each capture is a frame grabbed from the camera; when the set
 * is complete the frames go into the SAME reconstruction pipeline the manual
 * upload uses (upload photos → process → poll status), so nothing downstream
 * changes. If the camera is unavailable, a manual photo upload is offered.
 *
 * Author: Muhammad Hashir Javed
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { productApi } from '../api/endpoints.js'
import './AddProductModal.css'
import './ScanGuide.css'

const PER_RING = 8
const RINGS = [
  { key: 'eye', label: 'at eye level' },
  { key: 'high', label: 'from above' },
  { key: 'low', label: 'from below' },
]
const TOTAL = PER_RING * RINGS.length // 24 shots
const MIN_PHOTOS = 20 // the backend is the real authority
const MAX_EDGE = 1280 // downscale captured frames to keep uploads sane

/** The calibration prompt for a given step in the walk-around. */
function guideFor(step) {
  const ring = Math.floor(step / PER_RING)
  const pos = step % PER_RING
  if (step === 0) {
    return { arrow: 'target', title: 'Aim at the front of the piece', hint: 'Fill the circle with the object, hold steady, then capture.' }
  }
  if (pos === 0) {
    if (ring === 1) return { arrow: 'up', title: 'Raise the camera', hint: 'Hold it above the piece, angled down — start a new circle.' }
    if (ring === 2) return { arrow: 'down', title: 'Lower the camera', hint: 'Hold it below the piece, angled up — one last circle.' }
  }
  return { arrow: 'right', title: 'Move around to your right', hint: `Keep the piece centred, shooting ${RINGS[ring].label}.` }
}

export default function GuidedScanModal({ product, onClose, onReady }) {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const pollRef = useRef(null)
  const framesRef = useRef([])

  const [phase, setPhase] = useState('intro') // intro | capture | uploading | processing | ready | failed
  const [mode, setMode] = useState('camera') // camera | manual
  const [step, setStep] = useState(0)
  const [tooDark, setTooDark] = useState(false)
  const [error, setError] = useState('')
  const [manualFiles, setManualFiles] = useState([])

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
  }, [])

  const startCamera = useCallback(async () => {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play().catch(() => {})
      }
    } catch (ex) {
      setMode('manual')
      setError(
        ex?.name === 'NotAllowedError'
          ? 'Camera access was blocked. You can upload photos instead.'
          : 'No camera available here. You can upload photos instead.',
      )
    }
  }, [])

  // Run the camera while we're in the camera-based part of the flow.
  useEffect(() => {
    if (mode === 'camera' && (phase === 'intro' || phase === 'capture')) startCamera()
    return stopCamera
  }, [mode, phase, startCamera, stopCamera])

  // Clean everything up on unmount.
  useEffect(() => () => { clearInterval(pollRef.current); stopCamera() }, [stopCamera])

  // Light check: warn when the frame is too dark for a good scan.
  useEffect(() => {
    if (phase !== 'capture' || mode !== 'camera') return
    const id = setInterval(() => {
      const v = videoRef.current
      if (!v || !v.videoWidth) return
      const c = document.createElement('canvas')
      c.width = 24; c.height = 24
      const g = c.getContext('2d')
      g.drawImage(v, 0, 0, 24, 24)
      const { data } = g.getImageData(0, 0, 24, 24)
      let sum = 0
      for (let i = 0; i < data.length; i += 4) sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      setTooDark(sum / (data.length / 4) < 42)
    }, 700)
    return () => clearInterval(id)
  }, [phase, mode])

  const captureFrame = () => {
    const v = videoRef.current
    const canvas = canvasRef.current
    if (!v || !v.videoWidth || !canvas) return
    const scale = Math.min(1, MAX_EDGE / Math.max(v.videoWidth, v.videoHeight))
    canvas.width = Math.round(v.videoWidth * scale)
    canvas.height = Math.round(v.videoHeight * scale)
    canvas.getContext('2d').drawImage(v, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(
      (blob) => {
        if (!blob) return
        framesRef.current.push(blob)
        const next = step + 1
        if (next >= TOTAL) submit(framesRef.current)
        else setStep(next)
      },
      'image/jpeg',
      0.82,
    )
  }

  const startPolling = () => {
    clearInterval(pollRef.current)
    pollRef.current = setInterval(async () => {
      try {
        const s = await productApi.status(product.id)
        if (s.status === 'ready') { clearInterval(pollRef.current); setPhase('ready'); onReady?.() }
        else if (s.status === 'failed') { clearInterval(pollRef.current); setPhase('failed'); setError(s.error || 'The scan failed.') }
      } catch { /* keep polling through transient errors */ }
    }, 4000)
  }

  const submit = async (frames) => {
    stopCamera()
    setPhase('uploading'); setError('')
    try {
      const fd = new FormData()
      frames.forEach((b, i) => fd.append('photos', b, `shot-${String(i).padStart(2, '0')}.jpg`))
      await productApi.uploadPhotos(product.id, fd)
      await productApi.process(product.id)
      setPhase('processing')
      startPolling()
    } catch (ex) {
      setError(ex.message || 'Could not start the scan.')
      setPhase('capture')
    }
  }

  const submitManual = async () => {
    if (manualFiles.length < MIN_PHOTOS) { setError(`Add at least ${MIN_PHOTOS} photos. You have ${manualFiles.length}.`); return }
    submit(manualFiles)
  }

  const reset = () => { framesRef.current = []; setStep(0); setManualFiles([]); setError(''); setPhase('intro') }

  const g = guideFor(step)
  const captured = step // frames taken so far equals the current step
  const pct = Math.round((captured / TOTAL) * 100)

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal card scan-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal__head">
          <h2>Scan {product.name}</h2>
          <button type="button" className="modal__close" onClick={onClose} aria-label="Close">×</button>
        </div>

        {/* INTRO */}
        {phase === 'intro' && mode === 'camera' && (
          <>
            <div className="scan-stage">
              <video ref={videoRef} className="scan-video" playsInline muted />
              <div className="scan-frame" aria-hidden="true" />
              <p className="scan-stage__tip">Stand the piece in an open spot with even light. You’ll walk around it in three circles.</p>
            </div>
            {error && <p className="field-error" role="alert">{error}</p>}
            <div className="modal__actions">
              <button className="btn btn--ghost" onClick={() => setMode('manual')}>Upload photos instead</button>
              <button className="btn btn--primary" onClick={() => setPhase('capture')}>Start guided scan</button>
            </div>
          </>
        )}

        {/* CAPTURE */}
        {phase === 'capture' && (
          <>
            <div className="scan-stage">
              <video ref={videoRef} className="scan-video" playsInline muted />
              <div className={`scan-frame ${g.arrow === 'target' ? 'is-target' : ''}`} aria-hidden="true" />
              {g.arrow !== 'target' && <div className={`scan-arrow scan-arrow--${g.arrow}`} aria-hidden="true" />}

              <div className="scan-progress" role="status" aria-label={`${captured} of ${TOTAL} photos captured`}>
                <svg viewBox="0 0 36 36">
                  <circle className="scan-progress__track" cx="18" cy="18" r="16" />
                  <circle className="scan-progress__bar" cx="18" cy="18" r="16" pathLength="100" strokeDasharray={`${pct} 100`} />
                </svg>
                <span>{captured}<small>/{TOTAL}</small></span>
              </div>

              {tooDark && <div className="scan-warn">Too dark — add light for a cleaner scan</div>}
            </div>

            <div className="scan-guide">
              <strong>{g.title}</strong>
              <span>{g.hint}</span>
            </div>

            {error && <p className="field-error" role="alert">{error}</p>}

            <div className="modal__actions scan-actions">
              <button className="btn btn--ghost btn--sm" onClick={reset}>Restart</button>
              {captured >= MIN_PHOTOS && (
                <button className="btn btn--ghost btn--sm" onClick={() => submit(framesRef.current)}>Finish now</button>
              )}
              <button className="btn btn--primary scan-shutter" onClick={captureFrame} aria-label="Capture photo">
                Capture <span className="scan-shutter__dot" />
              </button>
            </div>
          </>
        )}

        {/* MANUAL FALLBACK */}
        {mode === 'manual' && (phase === 'intro' || phase === 'capture') && (
          <>
            <p className="field-hint">
              Photograph the piece from all around — a slow full circle, then a second circle higher and lower.
              Even lighting, matte surfaces and {MIN_PHOTOS}+ photos give the best result.
            </p>
            <div className="field">
              <label htmlFor="scan-photos">Photos</label>
              <input id="scan-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple
                onChange={(e) => { setManualFiles(Array.from(e.target.files || [])); setError('') }} />
              <span className="field-hint">
                {manualFiles.length} selected{manualFiles.length > 0 && manualFiles.length < MIN_PHOTOS ? ` — need ${MIN_PHOTOS - manualFiles.length} more` : ''}
              </span>
            </div>
            {error && <p className="field-error shake" role="alert">{error}</p>}
            <div className="modal__actions">
              <button className="btn btn--ghost" onClick={() => { setMode('camera'); setError('') }}>Use the camera</button>
              <button className="btn btn--primary" onClick={submitManual} disabled={manualFiles.length < MIN_PHOTOS}>Upload &amp; start scan</button>
            </div>
          </>
        )}

        {phase === 'uploading' && <p>Uploading {framesRef.current.length || manualFiles.length} photos…</p>}

        {phase === 'processing' && (
          <div className="scan-status">
            <div className="view__spinner" />
            <p>Building your 3D model. This can take several minutes — you can close this and check back; the scan keeps running.</p>
            <button className="btn btn--ghost btn--sm" onClick={onClose}>Close and keep scanning</button>
          </div>
        )}

        {phase === 'ready' && (
          <div className="scan-status">
            <p className="view__ok">Done — your model is ready to share in AR.</p>
            <button className="btn btn--primary" onClick={onClose}>Close</button>
          </div>
        )}

        {phase === 'failed' && (
          <div className="scan-status">
            <p className="field-error">{error}</p>
            <button className="btn btn--primary" onClick={reset}>Try again</button>
          </div>
        )}

        <canvas ref={canvasRef} hidden />
      </div>
    </div>
  )
}
