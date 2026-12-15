/**
 * Access page — customer enters a shop's live code to unlock that shop's private catalog.
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 */
import { useState } from 'react'
import CodeEntry from '../components/CodeEntry.jsx'
import Catalog from '../components/Catalog.jsx'
import { shops } from '../data/catalog.js'
import { codeFor } from '../utils/accessCode.js'

export default function Access() {
  const [shopId, setShopId] = useState(null)
  const shop = shops.find((s) => s.id === shopId)

  if (shop) {
    return (
      <div className="container">
        <header className="page-head">
          <span className="eyebrow">Unlocked · {shop.type} · {shop.city}</span>
          <h1>{shop.name}</h1>
          <p>You're viewing this shop's private catalog. Access ends when you leave this page.</p>
          <button className="btn btn--ghost btn--sm" onClick={() => setShopId(null)}>Lock catalog</button>
        </header>
        <Catalog shopId={shop.id} />
        <div style={{ height: 64 }} />
      </div>
    )
  }

  return (
    <div className="container" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 48, alignItems: 'center', padding: '64px 0 96px' }}>
      <div>
        <span className="eyebrow">For customers</span>
        <h1 style={{ fontSize: 'clamp(34px, 4vw, 52px)' }}>Unlock a shop's catalog</h1>
        <p style={{ color: 'var(--muted)', fontSize: 17, maxWidth: 460 }}>
          Shops on Intera keep their catalog private. When you visit, they show you a short code that changes every minute — type it here
          to browse their products in 3D.
        </p>
        <p style={{ fontSize: 13.5, color: 'var(--muted)' }}>
          Demo: the current code for Nest &amp; Grain is <code style={{ fontWeight: 600, color: 'var(--ink)' }}>{codeFor('nest')}</code> (also shown on the business dashboard).
        </p>
      </div>
      <CodeEntry onUnlock={setShopId} />
    </div>
  )
}
