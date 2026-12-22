/**
 * ShareDialog — issues a time-limited AR access code for a ready product and
 * shows the QR + link the shop hands to a customer. Replaces the old rotating
 * shop-wide code with the per-product share model.
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 */
import { useEffect, useState } from 'react'
import { sessionApi } from '../api/endpoints.js'
import './AddProductModal.css'

export default function ShareDialog({ product, onClose }) {
  const [link, setLink] = useState(null) // { code, url, qr, expiresAt, durationDays }
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  const issue = async () => {
    setError('')
    try {
      setLink(await sessionApi.issue(product.id))
    } catch (ex) {
      setError(ex.message || 'Could not create a share link.')
    }
  }

  useEffect(() => { issue() /* eslint-disable-next-line */ }, [])

  const copy = async () => {
    if (!link) return
    try { await navigator.clipboard.writeText(link.url); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* ignore */ }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal card modal--share" onClick={(e) => e.stopPropagation()}>
        <div className="modal__head">
          <h2>Share “{product.name}” in AR</h2>
          <button type="button" className="modal__close" onClick={onClose} aria-label="Close">×</button>
        </div>

        {error && (
          <>
            <p className="field-error" role="alert">{error}</p>
            <button className="btn btn--primary" onClick={issue}>Try again</button>
          </>
        )}

        {!error && !link && <p style={{ color: 'var(--muted)' }}>Creating a secure link…</p>}

        {link && (
          <div className="share">
            <img className="share__qr" src={link.qr} alt="QR code for this product" width={220} height={220} />
            <p className="share__hint">Print this QR for the showroom, or send the link. It opens the product in the customer’s room for {link.durationDays} days and can be renewed.</p>
            <div className="share__code">{link.code}</div>
            <div className="share__link">
              <input className="input" readOnly value={link.url} onFocus={(e) => e.target.select()} />
              <button className="btn btn--accent btn--sm" onClick={copy}>{copied ? 'Copied ✓' : 'Copy'}</button>
            </div>
            <a className="share__open" href={link.url} target="_blank" rel="noreferrer">Preview the AR page →</a>
          </div>
        )}
      </div>
    </div>
  )
}
