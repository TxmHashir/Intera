/**
 * Industries — tabbed showcase of how Intera adapts to each type of business.
 * Author: Wasif Ali Khan (FA24-BSE-019)
 */
import { useState } from 'react'
import './Industries.css'

const items = [
  {
    k: 'Interior designers',
    h: 'Show clients the finished room, not a mood board.',
    d: 'Designers build a full room in Room Studio and send the client a code. The client walks around the design, swaps pieces and approves it before anything is ordered.',
    points: ['Project-based catalogs per client', 'Client approves or comments on each piece', 'Itemised quote from the final room'],
    tone: '#6d7f6a',
  },
  {
    k: 'Furniture stores',
    h: 'Your whole showroom, open after closing time.',
    d: 'Stores list their stock once. Walk-in customers get a code at the counter and keep browsing at home in 3D, so they come back sure of what they want.',
    points: ['Stock and price kept in one place', 'Codes printed on receipts', 'See which items get placed most'],
    tone: '#c8643c',
  },
  {
    k: 'Restaurants',
    h: 'A 3D menu tied to the table.',
    d: 'Each table gets its own QR code. Diners see dishes as 3D models with portion size and price, and the code stops working once the table is cleared.',
    points: ['One QR code per table', 'Dishes shown at real portion size', 'Code resets between guests'],
    tone: '#3e4a6b',
  },
]

export default function Industries() {
  const [active, setActive] = useState(0)
  const it = items[active]
  return (
    <section className="section industries">
      <div className="container">
        <div className="section-head">
          <span className="eyebrow">Who it's for</span>
          <h2>One platform, a different flow for each trade.</h2>
        </div>
        <div className="industries__wrap">
          <div className="industries__tabs" role="tablist">
            {items.map((x, i) => (
              <button key={x.k} role="tab" aria-selected={i === active} className={i === active ? 'is-on' : ''} onClick={() => setActive(i)}>
                <span className="industries__bar" style={{ background: x.tone }} />
                {x.k}
              </button>
            ))}
          </div>
          <div className="industries__panel" style={{ '--tone': it.tone }}>
            <h3>{it.h}</h3>
            <p>{it.d}</p>
            <ul>
              {it.points.map((p) => <li key={p}>{p}</li>)}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}
