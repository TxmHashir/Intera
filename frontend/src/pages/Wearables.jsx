/**
 * Try-on products (wearables) manager — ported/adapted from the reference
 * wearables-manager.tsx. A .glb is checked and cleaned in the browser
 * (ModelReview → model-prep) before upload; the prepared file is what gets sent.
 * Everything else (images) uploads as-is. One multipart POST creates the row and
 * stores the asset (the backend does draft+upload+finalize in one call).
 * Author: Muhammad Hashir Javed (ported)
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ModelReview } from '../tryon/model-review.tsx'
import { wearableApi } from '../api/endpoints.js'
import './Wearables.css'

const TYPE_META = {
  glasses: { label: 'Glasses', accept: '.png,.webp,.glb,image/png,image/webp,model/gltf-binary', exts: ['png', 'webp', 'glb'], hint: 'Best: a 3D .glb in millimetres, front facing +Z, origin at the lens centre. Or a transparent PNG, front-on.' },
  earrings: { label: 'Earrings', accept: '.png,.webp,image/png,image/webp', exts: ['png', 'webp'], hint: 'A transparent PNG, one earring upright and front-on.' },
  necklace: { label: 'Necklace', accept: '.png,.webp,image/png,image/webp', exts: ['png', 'webp'], hint: 'A transparent PNG of the necklace, front-on.' },
  shoes: { label: 'Shoes', accept: '.png,.webp,image/png,image/webp', exts: ['png', 'webp'], hint: 'A transparent PNG of ONE shoe from the side, toe pointing RIGHT. It is mirrored for the other foot.' },
  top: { label: 'Top', accept: '.png,.webp,.glb,image/png,image/webp,model/gltf-binary', exts: ['png', 'webp', 'glb'], hint: 'Best: a 3D .glb (front +Z, Y up) — turns with the body, sleeves follow the arms. Or a transparent PNG, front-on.' },
  bottom: { label: 'Bottom', accept: '.png,.webp,.glb,image/png,image/webp,model/gltf-binary', exts: ['png', 'webp', 'glb'], hint: 'Best: a 3D .glb (front +Z, Y up) — legs bend with the knees. Or a transparent PNG, front-on.' },
}

const extOf = (name) => name.split('.').pop()?.toLowerCase() ?? ''
const is3D = (url) => /\.glb(\?|$)/i.test(url || '')

export default function Wearables() {
  const fileRef = useRef(null)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [type, setType] = useState('glasses')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [modelFile, setModelFile] = useState(null) // a chosen .glb awaiting prep
  const [prepared, setPrepared] = useState(null) // cleaned Blob from ModelReview

  const meta = TYPE_META[type]

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { wearables } = await wearableApi.list()
      setItems(wearables)
    } catch (ex) {
      setError(ex.message || 'Could not load your try-on products.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const onSubmit = async (e) => {
    e.preventDefault()
    const file = fileRef.current?.files?.[0]
    if (!name.trim()) return setError('Give the item a name.')
    if (!file) return setError('Choose a file to upload.')
    const ext = extOf(file.name)
    if (!meta.exts.includes(ext)) {
      return setError(`${meta.label} needs one of: ${meta.exts.map((x) => `.${x}`).join(', ')}`)
    }
    if (ext === 'glb' && !prepared) return setError('The 3D model is still being checked — wait for the preview.')

    const body = ext === 'glb' && prepared ? prepared : file
    const filename = ext === 'glb' ? `${name.trim().replace(/[^\w-]+/g, '_') || 'model'}.glb` : file.name

    setBusy(true)
    setError('')
    try {
      const fd = new FormData()
      fd.set('name', name.trim())
      fd.set('type', type)
      fd.set('asset', body, filename)
      await wearableApi.create(fd)
      setName('')
      if (fileRef.current) fileRef.current.value = ''
      setModelFile(null)
      setPrepared(null)
      await load()
    } catch (ex) {
      setError(ex.message || 'The upload failed.')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id) => {
    if (!window.confirm('Delete this try-on item and its file?')) return
    try {
      await wearableApi.remove(id)
      setItems((xs) => xs.filter((x) => x.id !== id))
    } catch (ex) {
      alert(ex.message || 'Could not delete the item.')
    }
  }

  return (
    <div className="container wear">
      <header className="wear__head">
        <div>
          <span className="eyebrow">Try-on products</span>
          <h1>Glasses, jewellery &amp; clothes</h1>
          <p>Items customers can try on their own face or body, live in the browser.</p>
        </div>
        <div className="wear__head-actions">
          <Link to="/dashboard" className="btn btn--ghost btn--sm">← Dashboard</Link>
          <Link to="/dashboard/try-on" className="btn btn--primary btn--sm">Open try-on →</Link>
        </div>
      </header>

      <div className="wear__grid">
        {/* Add form */}
        <form className="card wear__form" onSubmit={onSubmit}>
          <h2>Add an item</h2>

          <label className="wear__field">
            <span>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Gold aviators" disabled={busy} />
          </label>

          <label className="wear__field">
            <span>Type</span>
            <select value={type} onChange={(e) => setType(e.target.value)} disabled={busy}>
              <option value="glasses">Glasses</option>
              <option value="earrings">Earrings</option>
              <option value="necklace">Necklace</option>
              <option value="shoes">Shoes</option>
              <option value="top">Top (shirt, jacket, dress)</option>
              <option value="bottom">Bottom (trousers, skirt)</option>
            </select>
          </label>

          <label className="wear__field">
            <span>Asset file</span>
            <input
              ref={fileRef}
              type="file"
              accept={meta.accept}
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null
                setPrepared(null)
                setModelFile(f && extOf(f.name) === 'glb' ? f : null)
              }}
            />
            <small>{meta.hint}</small>
          </label>

          {modelFile && (
            <div className="tryon-shell wear__review">
              <ModelReview key={`${modelFile.name}-${modelFile.size}-${type}`} file={modelFile} type={type} onReady={setPrepared} />
            </div>
          )}

          {error && <p className="field-error" role="alert">{error}</p>}

          <button type="submit" className="btn btn--primary" disabled={busy || (modelFile !== null && prepared === null)}>
            {busy ? 'Uploading…' : 'Add item'}
          </button>
        </form>

        {/* List */}
        <div className="wear__list">
          {loading && <p style={{ color: 'var(--muted)' }}>Loading…</p>}
          {!loading && items.length === 0 && (
            <div className="card wear__empty">
              <p>No try-on items yet. Add glasses or jewellery on the left, then open the try-on page to line them up on a face.</p>
            </div>
          )}
          {items.map((item) => (
            <div key={item.id} className="card wear__item">
              <div className="wear__thumb">
                {is3D(item.assetUrl) ? <span className="wear__badge3d">3D</span>
                  : item.assetUrl ? <img src={item.assetUrl} alt="" />
                  : <span className="wear__badge3d">IMG</span>}
              </div>
              <div className="wear__item-main">
                <p className="wear__item-name">{item.name}</p>
                <div className="wear__tags">
                  <span className="wear__tag">{TYPE_META[item.type]?.label || item.type}</span>
                  {!item.assetPath && <span className="wear__tag wear__tag--warn">No file</span>}
                </div>
              </div>
              <Link to="/dashboard/try-on" className="btn btn--ghost btn--sm">Calibrate</Link>
              <button className="btn btn--sm wear__del" onClick={() => remove(item.id)}>Delete</button>
            </div>
          ))}
        </div>
      </div>

      <details className="card wear__help">
        <summary>What makes a 3D model look real in try-on</summary>
        <div>
          <p><strong>Best sources:</strong> the brand’s own CLO3D or Marvelous Designer files (export as glTF/.glb), or paid models on CGTrader, TurboSquid, Fab or Sketchfab. Check the licence allows commercial use.</p>
          <ul>
            <li><strong>Real fabric textures</strong> — a colour map plus a normal map. Untextured models look like plastic.</li>
            <li><strong>Clothes modelled on a body in an A-pose</strong>, sleeves and hems as open edges. The mannequin can stay — it is detected and left out.</li>
            <li><strong>Upright and facing forward</strong> — export with “Y up”; the preview shows the front, with a one-click turn if it is backwards.</li>
            <li><strong>Any size works</strong> — heavy models are slimmed down automatically before upload, keeping collar, cuff and hem edges.</li>
            <li><strong>Glasses</strong>: any units and orientation — converted to millimetres, turned to face forward and centred on the lenses automatically.</li>
          </ul>
        </div>
      </details>
    </div>
  )
}
