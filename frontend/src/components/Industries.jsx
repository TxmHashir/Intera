/**
 * Industries ("Business types") — tabbed showcase of how Intera adapts to each
 * trade, beside the folder that holds the deck's 3×2 grid (#deck-s3).
 * Author: Wasif Ali Khan (FA24-BSE-019)
 */
import { useState } from 'react'
import Words from './Words.jsx'
import './Industries.css'

const items = [
  {
    k: 'Interior designers',
    shop: 'Nest & Grain Interiors',
    h: 'Show clients the finished room, not a mood board.',
    d: 'Designers build a full room in Room Studio and send the client a code. The client walks around the design, swaps pieces and approves it before anything is ordered.',
    points: ['Project-based catalogs per client', 'Client approves or comments on each piece', 'Itemised quote from the final room'],
  },
  {
    k: 'Furniture stores',
    shop: 'Oakline Furniture',
    h: 'Your whole showroom, open after closing time.',
    d: 'Stores list their stock once. Walk-in customers get a code at the counter and keep browsing at home in 3D, so they come back sure of what they want.',
    points: ['Stock and price kept in one place', 'Codes printed on receipts', 'See which items get placed most'],
  },
  {
    k: 'Restaurants',
    shop: 'Karahi House',
    h: 'A 3D menu tied to the table.',
    d: 'Each table gets its own QR code. Diners see dishes as 3D models with portion size and price, and the code stops working once the table is cleared.',
    points: ['One QR code per table', 'Dishes shown at real portion size', 'Code resets between guests'],
  },
]

export default function Industries() {
  const [active, setActive] = useState(0)
  const it = items[active]
  return (
    <section className="types" id="types" data-sec>
      <div className="types__copy">
        <h2><Words>It works the way your shop works.</Words></h2>
        <div className="types__swap" key={active}>
          <p className="types__desc" aria-live="polite">{it.d}</p>
          <ul className="types__points">
            {it.points.map((p) => <li key={p}>{p}</li>)}
          </ul>
        </div>
        <div className="types__tabs" role="tablist">
          {items.map((x, i) => (
            <button key={x.k} role="tab" aria-selected={i === active} className={i === active ? 'is-on' : ''} onClick={() => setActive(i)}>
              {x.k}
            </button>
          ))}
        </div>
      </div>

      <div className="folder">
        <div className="folder__lip">{it.shop}</div>
        <div className="folder__in">
          <div className="folder__slots" id="deck-s3" />
        </div>
      </div>
    </section>
  )
}
