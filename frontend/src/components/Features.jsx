/**
 * Features — the core benefits of Intera, as a card grid with inline icons.
 * Author: Wasif Ali Khan (FA24-BSE-019)
 */
import './Features.css'

const icon = {
  cube: <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zm0 0v18M4 7.5l8 4.5 8-4.5" />,
  key: <path d="M15 7a4 4 0 11-3.9 4.9L4 19v-3h3v-3h3l1.1-1.1A4 4 0 0115 7zm1 2h.01" />,
  browser: <path d="M3 5h18v14H3zM3 9h18M7 7h.01M10 7h.01" />,
  swap: <path d="M7 7h11l-3-3M17 17H6l3 3" />,
  store: <path d="M4 10l1-5h14l1 5M5 10v9h14v-9M4 10h16M9 19v-5h6v5" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
}

const features = [
  { i: 'cube', t: 'True-to-size 3D models', d: 'Every product is a 3D model at real dimensions, so customers can judge if a sofa actually fits the wall.' },
  { i: 'key', t: 'Expiring access codes', d: 'A shop’s catalog opens with a code that renews every minute. Shared screenshots stop working on their own.' },
  { i: 'browser', t: 'Runs in the browser', d: 'No app download. Customers open Intera on any phone or laptop and start placing furniture right away.' },
  { i: 'swap', t: 'Swap and recolour live', d: 'Replace a table with another one, try a different fabric, and watch the room total update instantly.' },
  { i: 'store', t: 'Built per business type', d: 'Interior designers, furniture shops and restaurants each get a flow that fits how they actually sell.' },
  { i: 'chart', t: 'Know what gets placed', d: 'The dashboard shows which products customers try in their rooms most, not just which pages they open.' },
]

export default function Features() {
  return (
    <section className="section features">
      <div className="container">
        <div className="section-head">
          <span className="eyebrow">Why Intera</span>
          <h2>A showroom that fits in a customer's pocket.</h2>
          <p>Photos can't tell you whether a sofa suits your room. Intera lets people try it before they visit or buy.</p>
        </div>
        <div className="features__grid">
          {features.map((f) => (
            <article key={f.t} className="features__item tilt">
              <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {icon[f.i]}
              </svg>
              <h3>{f.t}</h3>
              <p>{f.d}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
