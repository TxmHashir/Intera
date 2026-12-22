/**
 * Pricing — plan cards with a monthly / yearly switch.
 * Author: Tayab (FA24-BSE-007)
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import './Pricing.css'

const plans = [
  { name: 'Starter', monthly: 0, blurb: 'For trying Intera with a few pieces.', features: ['Up to 10 products', 'Live access codes', 'Room Studio for customers'], cta: 'Start free' },
  { name: 'Studio', monthly: 4999, blurb: 'For shops and designers selling every week.', features: ['Up to 150 products', '3D modelling for 20 items / month', 'Placement analytics', 'Custom shop branding'], cta: 'Choose Studio', featured: true },
  { name: 'Showroom', monthly: 12999, blurb: 'For multi-branch stores and restaurants.', features: ['Unlimited products', 'Per-table QR codes', 'Multiple staff accounts', 'Priority support'], cta: 'Talk to us' },
  
]

export default function Pricing() {
  const [yearly, setYearly] = useState(false)
  const { user, shop } = useAuth()
  // Signed-in owners jump straight to their billing page; everyone else signs in first.
  const ctaHref = user ? (shop ? '/dashboard/billing' : '/onboarding') : '/login'
  const price = (m) => (m === 0 ? 'Free' : `Rs ${(yearly ? Math.round(m * 10 / 12) : m).toLocaleString('en-PK')}`)

  return (
    <section className="section pricing" id="pricing">
      <div className="container">
        <div className="pricing__head">
          <div className="section-head" style={{ marginBottom: 0 }}>
            <span className="eyebrow">Pricing</span>
            <h2>Simple plans in rupees.</h2>
            <p>Pay monthly, or yearly and get two months free.</p>
          </div>
          <label className="pricing__switch">
            <span className={!yearly ? 'is-on' : ''}>Monthly</span>
            <input type="checkbox" checked={yearly} onChange={(e) => setYearly(e.target.checked)} aria-label="Bill yearly" />
            <span className="pricing__track" aria-hidden="true" />
            <span className={yearly ? 'is-on' : ''}>Yearly</span>
          </label>
        </div>

        <div className="pricing__grid">
          {plans.map((p) => (
            <article key={p.name} className={`pricing__card tilt ${p.featured ? 'is-featured' : ''}`}>
              {p.featured && <span className="pricing__badge">Most popular</span>}
              <h3>{p.name}</h3> 
              <p className="pricing__blurb">{p.blurb}</p>
              <div className="pricing__price">
                {price(p.monthly)}
                {p.monthly > 0 && <span>/ month</span>}
              </div>
              <ul>
                {p.features.map((f) => <li key={f}>{f}</li>)}
              </ul>
              <Link to={ctaHref} className={`btn ${p.featured ? 'btn--accent' : 'btn--ghost'}`}>{p.cta}</Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
