/**
 * EducationDashboard — the home of the Education section. It is completely
 * separate from the business (home/apparel) dashboard: education accounts land
 * here and only ever see AR learning tools, never the product catalog, Room
 * Studio or try-on. Gated by RequireFeature feature="education".
 *
 * The tool grid is intentionally modular so more learning experiences (other
 * organs, systems, subjects) slot in beside the Human Heart later.
 *
 * Author: Tayab (layout) · Muhammad Hashir Javed (wiring)
 */
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import './education.css'

const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

// Learning experiences. Add more entries here as the module grows; `ready:false`
// renders an inert "coming soon" tile.
const TOOLS = [
  {
    id: 'heart',
    to: '/education/heart',
    ready: true,
    emoji: '🫀',
    title: 'Interactive Human Heart',
    blurb: 'Scan a textbook figure to explore a beating 3D heart — blood flow, exploded view, cross-section and tappable anatomy.',
    tag: 'AR Learning',
  },
  {
    id: 'skeleton',
    to: '/education/skeleton',
    ready: true,
    emoji: '🦴',
    title: 'Interactive Human Skeleton',
    blurb: 'Scan a textbook figure to stand up a 3D skeleton — move each joint, pull it apart, focus on a region, tap any bone and take the "find the bone" quiz.',
    tag: 'AR Learning',
  },
  {
    id: 'soon-cell',
    ready: false,
    emoji: '🧫',
    title: 'The animal cell',
    blurb: 'More anatomical AR experiences are on the way.',
    tag: 'Coming soon',
  },
]

export default function EducationDashboard() {
  const { shop, logout } = useAuth()

  return (
    <div className="container edu">
      <header className="edu__head">
        <div>
          <span className="eyebrow">Education dashboard</span>
          <h1>{greeting()}, {shop?.name || 'there'}</h1>
          <p>Interactive AR learning experiences for your classroom.</p>
        </div>
        <div className="edu__actions">
          <Link to="/dashboard/billing" className="btn btn--ghost btn--sm">Billing</Link>
          <button className="btn btn--ghost btn--sm" onClick={logout}>Sign out</button>
        </div>
      </header>

      <section>
        <div className="edu__section-head">
          <h2>AR Learning</h2>
          <span>{TOOLS.filter((t) => t.ready).length} available</span>
        </div>

        <div className="edu__grid">
          {TOOLS.map((tool) => {
            const inner = (
              <>
                <span className="edu__emoji" aria-hidden="true">{tool.emoji}</span>
                <span className="edu__tag">{tool.tag}</span>
                <h3>{tool.title}</h3>
                <p>{tool.blurb}</p>
                {tool.ready ? <span className="edu__cta">Open →</span> : null}
              </>
            )
            return tool.ready ? (
              <Link key={tool.id} to={tool.to} className="card edu__tool">{inner}</Link>
            ) : (
              <div key={tool.id} className="card edu__tool edu__tool--soon" aria-disabled="true">{inner}</div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
