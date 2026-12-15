/**
 * Dashboard — business owner overview: metrics, live access code and product table.
 * Layout by Tayab (FA24-BSE-007); embeds AccessCode by Muhammad Shayan Hassan.
 */
import { Link } from 'react-router-dom'
import StatCard from '../components/StatCard.jsx'
import ProductTable from '../components/ProductTable.jsx'
import AccessCode from '../components/AccessCode.jsx'
import { products } from '../data/catalog.js'
import './Dashboard.css'

// Sample analytics until the API's /api/analytics endpoint is connected.
const PLACEMENTS = { p2: 64, p6: 51, p7: 38, p8: 72, p12: 45 }
const VIEWS = { p2: 1420, p6: 980, p7: 610, p8: 1630, p12: 1105 }

const rows = products
  .filter((p) => p.shop === 'nest')
  .map((p) => ({ ...p, placements: PLACEMENTS[p.id] ?? 0, views: VIEWS[p.id] ?? 0, inStock: p.id !== 'p7' }))

const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

export default function Dashboard() {
  return (
    <div className="container dash">
      <header className="dash__head">
        <div>
          <span className="eyebrow">Business dashboard</span>
          <h1>{greeting()}, Nest &amp; Grain</h1>
          <p>Here's how customers used your 3D catalog in the last 30 days.</p>
        </div>
        <div className="dash__actions">
          <Link to="/studio" className="btn btn--ghost btn--sm">Open Room Studio</Link>
          <button className="btn btn--primary btn--sm">+ Add product</button>
        </div>
      </header>

      <div className="dash__stats">
        <StatCard label="Catalog unlocks" value="412" change={18} series={[12, 18, 15, 22, 19, 27, 31, 29, 36]} />
        <StatCard label="Pieces placed in rooms" value="270" change={24} series={[8, 10, 14, 13, 18, 21, 20, 26, 30]} />
        <StatCard label="Quote requests" value="37" change={9} series={[2, 3, 3, 5, 4, 4, 6, 5, 5]} />
        <StatCard label="Avg. session" value="6m 12s" change={-4} series={[7, 6.8, 6.9, 6.5, 6.6, 6.3, 6.4, 6.1, 6.2]} />
      </div>

      <div className="dash__grid">
        <section>
          <div className="dash__section-head">
            <h2>Your products</h2>
            <span>Click a column to sort</span>
          </div>
          <ProductTable rows={rows} />
        </section>
        <aside>
          <AccessCode shopId="nest" shopName="Nest & Grain Interiors" />
        </aside>
      </div>
    </div>
  )
}
