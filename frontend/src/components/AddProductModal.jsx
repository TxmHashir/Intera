/**
 * AddProductModal — create a product with an optional thumbnail and 3D model.
 * With a model it is immediately "ready"; without one it waits as "processing"
 * (the photo-scan reconstruction flow fills it in later).
 * Author: Muhammad Hashir Javed
 */
import { useState } from 'react'
import { productApi } from '../api/endpoints.js'
import './AddProductModal.css'

export default function AddProductModal({ onClose, onCreated }) {
  const [values, setValues] = useState({ name: '', sku: '', dimensions: '' })
  const [thumbnail, setThumbnail] = useState(null)
  const [model, setModel] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    if (!values.name.trim()) { setError('Please enter a product name.'); return }
    setSubmitting(true); setError('')
    try {
      const form = new FormData()
      form.append('name', values.name.trim())
      if (values.sku.trim()) form.append('sku', values.sku.trim())
      if (values.dimensions.trim()) form.append('dimensions', values.dimensions.trim())
      if (thumbnail) form.append('thumbnail', thumbnail)
      if (model) form.append('model', model)
      await productApi.create(form)
      onCreated()
    } catch (ex) {
      setError(ex.message || 'Could not create the product.')
      setSubmitting(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal card" onClick={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
        <div className="modal__head">
          <h2>Add a product</h2>
          <button type="button" className="modal__close" onClick={onClose} aria-label="Close">×</button>
        </div>

        <div className="field">
          <label htmlFor="p-name">Name</label>
          <input id="p-name" className="input" value={values.name} onChange={set('name')} placeholder="e.g. Margalla 3-Seat Sofa" />
        </div>
        <div className="modal__row">
          <div className="field">
            <label htmlFor="p-sku">SKU (optional)</label>
            <input id="p-sku" className="input" value={values.sku} onChange={set('sku')} placeholder="SOFA-001" />
          </div>
          <div className="field">
            <label htmlFor="p-dim">Dimensions (optional)</label>
            <input id="p-dim" className="input" value={values.dimensions} onChange={set('dimensions')} placeholder="210 × 90 × 85 cm" />
          </div>
        </div>

        <div className="field">
          <label htmlFor="p-thumb">Thumbnail (JPEG / PNG / WebP)</label>
          <input id="p-thumb" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setThumbnail(e.target.files?.[0] || null)} />
        </div>
        <div className="field">
          <label htmlFor="p-model">3D model (.glb / .gltf / .usdz) — optional</label>
          <input id="p-model" type="file" accept=".glb,.gltf,.usdz,model/gltf-binary" onChange={(e) => setModel(e.target.files?.[0] || null)} />
          <span className="field-hint">Leave empty to add the model later via a photo scan.</span>
        </div>

        {error && <p className="field-error" role="alert">{error}</p>}

        <div className="modal__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn--primary" disabled={submitting}>
            {submitting ? 'Adding…' : 'Add product'}
          </button>
        </div>
      </form>
    </div>
  )
}
