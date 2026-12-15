/**
 * HowItWorks — three-step explainer with a toggle between the customer and business view.
 * Author: Wasif Ali Khan (FA24-BSE-019)
 */
import { useState } from 'react'
import './HowItWorks.css'

const flows = {
  customer: [
    { t: 'Get the code', d: 'At the shop, or over WhatsApp, the seller shows you a 6-character code.' },
    { t: 'Unlock the catalog', d: 'Type it on Intera. The shop’s products open in 3D — no account needed to look.' },
    { t: 'Place it in your room', d: 'Drop pieces into Room Studio, move and recolour them, then request a quote.' },
  ],
  business: [
    { t: 'Upload products', d: 'Add photos, sizes and prices. Intera’s team turns them into 3D models.' },
    { t: 'Share a live code', d: 'Your dashboard shows a code that renews every minute. Renew early with one tap.' },
    { t: 'Close with confidence', d: 'See which pieces customers placed and follow up with quotes that match.' },
  ],
}

export default function HowItWorks() {
  const [who, setWho] = useState('customer')
  return (
    <section className="section how">
      <div className="container">
        <div className="how__head">
          <div className="section-head" style={{ marginBottom: 0 }}>
            <span className="eyebrow">How it works</span>
            <h2>Three steps, either side of the counter.</h2>
          </div>
          <div className="how__toggle" role="tablist">
            <button role="tab" aria-selected={who === 'customer'} className={who === 'customer' ? 'is-on' : ''} onClick={() => setWho('customer')}>For customers</button>
            <button role="tab" aria-selected={who === 'business'} className={who === 'business' ? 'is-on' : ''} onClick={() => setWho('business')}>For businesses</button>
          </div>
        </div>
        <ol className="how__steps">
          {flows[who].map((s, i) => (
            <li key={s.t} className="how__step">
              <span className="how__num">0{i + 1}</span>
              <h3>{s.t}</h3>
              <p>{s.d}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
