/**
 * Dashboard — business owner overview backed by the live API: real metrics,
 * the shop's product catalog, per-product AR share codes, and product add/delete.
 * Layout by Tayab (FA24-BSE-007); data wiring by Muhammad Hashir Javed.
 */
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import StatCard from '../components/StatCard.jsx'
import AddProductModal from '../components/AddProductModal.jsx'
import ShareDialog from '../components/ShareDialog.jsx'
import ScanModal from '../components/ScanModal.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { shopFeatures } from '../utils/shopKind.js'
import { dashboardApi, productApi, sessionApi } from '../api/endpoints.js'
import './Dashboard.css'

const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/** Change % = second half of the series vs the first half, for the sparkline arrow. */
function changeFromSeries(series) {
  if (!series || series.length < 4) return 0
  const mid = Math.floor(series.length / 2)
  const first = series.slice(0, mid).reduce((a, b) => a + b, 0)
  const second = series.slice(mid).reduce((a, b) => a + b, 0)
  if (first === 0) return second > 0 ? 100 : 0
  return Math.round(((second - first) / first) * 100)
}

const STATUS_LABEL = { ready: 'Ready', processing: 'Processing', failed: 'Failed' }

export default function Dashboard() {
  const { shop, logout } = useAuth()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const [sharing, setSharing] = useState(null) // product being shared
  const [scanning, setScanning] = useState(null) // product being scanned
  const [opening, setOpening] = useState(null) // product id whose AR view is being opened

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [dash, prods] = await Promise.all([dashboardApi.get(), productApi.list()])
      setData(dash)
      setProducts(prods.products)
    } catch (ex) {
      setError(ex.message || 'Could not load your dashboard.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const removeProduct = async (id) => {
    if (!window.confirm('Delete this product? Its model and any share links are removed.')) return
    try {
      await productApi.remove(id)
      setProducts((ps) => ps.filter((p) => p.id !== id))
    } catch (ex) {
      alert(ex.message || 'Could not delete the product.')
    }
  }

  // Owner opens their own product in AR: mint a view session, then go to the viewer.
  const viewInAR = async (product) => {
    setOpening(product.id)
    try {
      const session = await sessionApi.issue(product.id)
      navigate(`/v/${session.code}`)
    } catch (ex) {
      alert(ex.message || 'Could not open this product in AR.')
      setOpening(null)
    }
  }

  const stats = data?.stats
  const series = data?.scanSeries || []
  const features = shopFeatures(shop)

  return (
    <div className="container dash">
      <header className="dash__head">
        <div>
          <span className="eyebrow">Business dashboard</span>
          <h1>{greeting()}, {shop?.name || 'there'}</h1>
          <p>Here’s how customers used your 3D catalog in the last 30 days.</p>
        </div>
        <div className="dash__actions">
          {features.roomStudio && (
            <Link to="/studio" className="btn btn--ghost btn--sm">Open Room Studio</Link>
          )}
          {features.tryOn && (
            <>
              <Link to="/dashboard/wearables" className="btn btn--ghost btn--sm">Try-on products</Link>
              <Link to="/dashboard/try-on" className="btn btn--ghost btn--sm">Try-on</Link>
            </>
          )}
          <Link to="/dashboard/billing" className="btn btn--ghost btn--sm">Billing</Link>
          <button className="btn btn--primary btn--sm" onClick={() => setAdding(true)}>+ Add product</button>
          <button className="btn btn--ghost btn--sm" onClick={logout}>Sign out</button>
        </div>
      </header>

      {error && <p className="field-error" role="alert">{error}</p>}
      {loading && <p style={{ color: 'var(--muted)' }}>Loading…</p>}

      {stats && (
        <div className="dash__stats">
          <StatCard label="Catalog unlocks (30d)" value={String(stats.unlocks)} change={changeFromSeries(series)} series={series} />
          <StatCard label="Products ready" value={`${stats.products.ready}/${stats.products.total}`} change={0} series={[]} />
          <StatCard label="Active share links" value={String(stats.activeSessions)} change={0} series={[]} />
          <StatCard label="Renewals (30d)" value={String(stats.renewals)} change={0} series={[]} />
        </div>
      )}

      <div className="dash__grid dash__grid--single">
        <section>
          <div className="dash__section-head">
            <h2>Your products</h2>
            <span>{products.length} item{products.length === 1 ? '' : 's'}</span>
          </div>

          {!loading && products.length === 0 && (
            <div className="card dash__empty">
              <p>No products yet. Add your first piece — upload a photo and a 3D model, or start a photo scan.</p>
              <button className="btn btn--primary btn--sm" onClick={() => setAdding(true)}>+ Add your first product</button>
            </div>
          )}

          {products.length > 0 && (
            <div className="ptable card">
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Dimensions</th>
                    <th>Status</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div className="ptable__product">
                          <span className="ptable__thumb ptable__thumb--img">
                            {p.thumbnailUrl
                              ? <img src={p.thumbnailUrl} alt="" />
                              : <span className="ptable__thumb-ph" aria-hidden="true" />}
                          </span>
                          <span>
                            <strong>{p.name}</strong>
                            <small>{p.sku || '—'}</small>
                          </span>
                        </div>
                      </td>
                      <td>{p.dimensions || '—'}</td>
                      <td>
                        <span className={`dash__status dash__status--${p.status}`}>{STATUS_LABEL[p.status] || p.status}</span>
                      </td>
                      <td className="ptable__row-actions">
                        {p.status === 'ready' ? (
                          <>
                            <button className="btn btn--primary btn--sm" title="Open this product in AR yourself" disabled={opening === p.id} onClick={() => viewInAR(p)}>
                              {opening === p.id ? 'Opening…' : 'View in AR'}
                            </button>
                            <button className="btn btn--accent btn--sm" title="Create a shareable AR link" onClick={() => setSharing(p)}>
                              Share in AR
                            </button>
                          </>
                        ) : (
                          <button className="btn btn--accent btn--sm" title="Upload photos to build a 3D model" onClick={() => setScanning(p)}>
                            {p.status === 'failed' ? 'Retry scan' : 'Photo scan'}
                          </button>
                        )}
                        <button className="btn btn--ghost btn--sm" onClick={() => removeProduct(p.id)}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {adding && (
        <AddProductModal
          onClose={() => setAdding(false)}
          onCreated={() => { setAdding(false); load() }}
        />
      )}
      {sharing && <ShareDialog product={sharing} onClose={() => setSharing(null)} />}
      {scanning && (
        <ScanModal
          product={scanning}
          onClose={() => { setScanning(null); load() }}
          onReady={() => load()}
        />
      )}
    </div>
  )
}
