/**
 * ScanModal — photo-to-3D reconstruction flow for a product.
 * Upload photos (KIRI needs 20+), start the scan, then poll status until the
 * model is ready or the scan fails. Mirrors the reference's scan panel.
 * Author: Muhammad Hashir Javed
 */
import { useEffect, useRef, useState } from 'react'
import { productApi } from '../api/endpoints.js'
import './AddProductModal.css'

const MIN_PHOTOS = 20 // KIRI default; the backend is the real authority.

export default function ScanModal({ product, onClose, onReady }) {
  const [files, setFiles] = useState([])
  const [uploaded, setUploaded] = useState(0)
  const [phase, setPhase] = useState('pick') // pick | uploading | processing | ready | failed
  const [error, setError] = useState('')
  const pollRef = useRef(null)

  useEffect(() => () => clearInterval(pollRef.current), [])

  const onPick = (e) => {
    setFiles(Array.from(e.target.files || []))
    setError('')
  }

  const uploadAndScan = async () => {
    if (files.length < MIN_PHOTOS) {
      setError(`Add at least ${MIN_PHOTOS} photos. You have ${files.length}.`)
      return
    }
    setPhase('uploading'); setError('')
    try {
      const form = new FormData()
      for (const f of files) form.append('photos', f)
      const up = await productApi.uploadPhotos(product.id, form)
      setUploaded(up.total)
      await productApi.process(product.id)
      setPhase('processing')
      startPolling()
    } catch (ex) {
      setError(ex.message || 'Could not start the scan.')
      setPhase('pick')
    }
  }

  const startPolling = () => {
    clearInterval(pollRef.current)
    pollRef.current = setInterval(async () => {
      try {
        const s = await productApi.status(product.id)
        if (s.status === 'ready') {
          clearInterval(pollRef.current)
          setPhase('ready')
          onReady?.()
        } else if (s.status === 'failed') {
          clearInterval(pollRef.current)
          setPhase('failed')
          setError(s.error || 'The scan failed.')
        }
      } catch {
        /* keep polling; a transient error shouldn't end the scan */
      }
    }, 4000)
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal card" onClick={(e) => e.stopPropagation()}>
        <div className="modal__head">
          <h2>Photo scan — {product.name}</h2>
          <button type="button" className="modal__close" onClick={onClose} aria-label="Close">×</button>
        </div>

        {phase === 'pick' && (
          <>
            <p className="field-hint">
              Photograph the piece from all around — a slow full circle, then a second circle higher and lower.
              Even lighting, matte surfaces, and {MIN_PHOTOS}+ photos give the best result.
            </p>
            <div className="field">
              <label htmlFor="scan-photos">Photos</label>
              <input id="scan-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={onPick} />
              <span className="field-hint">{files.length} selected{files.length > 0 && files.length < MIN_PHOTOS ? ` — need ${MIN_PHOTOS - files.length} more` : ''}</span>
            </div>
            {error && <p className="field-error shake" role="alert">{error}</p>}
            <div className="modal__actions">
              <button className="btn btn--ghost" onClick={onClose}>Cancel</button>
              <button className="btn btn--primary" onClick={uploadAndScan} disabled={files.length < MIN_PHOTOS}>
                Upload &amp; start scan
              </button>
            </div>
          </>
        )}

        {phase === 'uploading' && <p>Uploading {files.length} photos…</p>}

        {phase === 'processing' && (
          <div className="scan-status">
            <div className="view__spinner" />
            <p>Building your 3D model from {uploaded} photos. This can take several minutes — you can close this and check back; the scan keeps running.</p>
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
            <button className="btn btn--primary" onClick={() => { setPhase('pick'); setFiles([]) }}>Try again</button>
          </div>
        )}
      </div>
    </div>
  )
}
