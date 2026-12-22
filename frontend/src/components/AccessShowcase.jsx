/**
 * AccessShowcase (W5) — marketing showcase of Intera's access codes: a lime
 * panel with a scrolling marquee, a live code that renews, a tilted QR card,
 * and round icon chips that drop, bounce and roll away from the pointer.
 * This is a landing teaser — the working flow lives on /access and /v/:code.
 */
import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { deckCards } from '../data/deck.js'
import './AccessShowcase.css'

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // no I, L, O, 0, 1
const makeCode = () => Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('')
const SHOP = 'Nest & Grain Interiors'
const WINDOW_MIN = 60

const CHIP_ICONS = [
  'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 9h6v6H9z',
  'm12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  'M20 12a8 8 0 1 1-2.5-5.8M20 3v4.5h-4.5',
  'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM12 8v4.5l3 2',
  'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z',
  'M7 4h10v8H7zM5 12h14v3H5zM7 15v5M17 15v5',
  'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
  'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 6 6l1-1',
  'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
]

function fmt(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2, '0')}`
}

export default function AccessShowcase() {
  const [code, setCode] = useState(makeCode)
  const [oldCode, setOldCode] = useState(null)
  const [expiresAt, setExpiresAt] = useState(() => Date.now() + WINDOW_MIN * 60000)
  const [left, setLeft] = useState(WINDOW_MIN * 60000)
  const [qr, setQr] = useState(null)
  const [note, setNote] = useState('')
  const chipsRef = useRef(null)
  const kickRef = useRef(() => {})

  // countdown
  useEffect(() => {
    const id = setInterval(() => setLeft(expiresAt - Date.now()), 1000)
    setLeft(expiresAt - Date.now())
    return () => clearInterval(id)
  }, [expiresAt])

  // QR of a sample shop link
  useEffect(() => {
    QRCode.toDataURL(`https://intera.app/nest-grain/${code}`, { width: 512, margin: 1, color: { dark: '#1a1a1a', light: '#ffffff' } })
      .then(setQr).catch(() => setQr(null))
  }, [code])

  const renew = () => {
    setOldCode(code)
    let next = makeCode()
    while (next === code) next = makeCode()
    setCode(next)
    setExpiresAt(Date.now() + WINDOW_MIN * 60000)
    setNote(`Renewed — the old code ${code} stopped at once.`)
    kickRef.current()
  }
  const tryOld = () => {
    setNote(oldCode ? `${oldCode}: that code no longer works. Ask the shop for the live one.` : 'No old code yet — renew this one first, then try again.')
  }

  // physics chips: drop in, bounce, roll away from the pointer
  useEffect(() => {
    const box = chipsRef.current
    if (!box) return
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const nodes = [...box.children]
    const state = nodes.map((n, i) => ({ n, x: 60 + i * 90, y: -80 - i * 110, vx: ((i % 3) - 1) * 1.6, vy: 0, a: i * 20 }))
    let ptr = null, rest = 0, raf = 0
    const r = () => (nodes[0]?.offsetWidth || 64) / 2

    kickRef.current = () => { rest = 0; state.forEach((c) => { c.vy = -6 - Math.random() * 8; c.vx += (Math.random() - 0.5) * 9 }) }

    function step() {
      const W = box.clientWidth, H = box.clientHeight, rad = r()
      let mv = 0
      state.forEach((c) => {
        c.vy += 0.55
        if (ptr) {
          const dx = c.x - ptr[0], dy = c.y - ptr[1], d = Math.hypot(dx, dy)
          if (d < rad + 46) { c.vx += (dx / (d || 1)) * 1.6; c.vy += (dy / (d || 1)) * 1.6 }
        }
        c.vx *= 0.985; c.x += c.vx; c.y += c.vy
        if (c.x < rad + 10) { c.x = rad + 10; c.vx *= -0.6 }
        if (c.x > W - rad - 10) { c.x = W - rad - 10; c.vx *= -0.6 }
        if (c.y > H - rad - 14) { c.y = H - rad - 14; c.vy *= Math.abs(c.vy) > 2 ? -0.48 : 0; c.vx *= 0.96 }
      })
      // separate overlapping chips
      for (let pass = 0; pass < 3; pass++)
        for (let i = 0; i < state.length; i++)
          for (let j = i + 1; j < state.length; j++) {
            const a = state[i], b = state[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1
            if (d < 2 * rad) {
              const o = (2 * rad - d) / 2, ux = dx / d, uy = dy / d
              a.x -= ux * o; a.y -= uy * o; b.x += ux * o; b.y += uy * o
            }
          }
      state.forEach((c) => { c.a += c.vx / rad * 57; mv += Math.abs(c.vx) + Math.abs(c.vy); c.n.style.transform = `translate(${c.x - rad}px,${c.y - rad}px) rotate(${c.a}deg)` })
      rest = mv < 4 ? rest + 1 : 0
      if (rest < 120) raf = requestAnimationFrame(step)
    }

    if (reduce) {
      state.forEach((c, i) => { c.n.style.transform = `translate(${20 + i * 84}px,${box.clientHeight - 90}px)` })
    } else {
      const move = (e) => { const q = box.getBoundingClientRect(); ptr = [e.clientX - q.left, e.clientY - q.top]; rest = 0; if (!raf) raf = requestAnimationFrame(step) }
      const leave = () => { ptr = null }
      box.addEventListener('pointermove', move)
      box.addEventListener('pointerleave', leave)
      raf = requestAnimationFrame(step)
      return () => { cancelAnimationFrame(raf); box.removeEventListener('pointermove', move); box.removeEventListener('pointerleave', leave) }
    }
  }, [])

  const marquee = (
    <span className="access__mq-run">
      Codes expire
      <b style={{ '--c': 'var(--prod-orange)' }}><img src={deckCards[0].img} alt="" /></b>
      Renew in one tap
      <b style={{ '--c': 'var(--prod-red)' }}><img src={deckCards[4].img} alt="" /></b>
      Old codes stop at once
      <b style={{ '--c': 'var(--prod-blue)' }}><img src={deckCards[2].img} alt="" /></b>
    </span>
  )

  return (
    <section className="access" id="codes" data-sec>
      <div className="access__mq" aria-hidden="true">
        {marquee}{marquee}{marquee}{marquee}
      </div>

      <div className="access__grid">
        <div className="access__main">
          <h2 className="access__hidden">Access codes</h2>
          <div className="access__code" aria-live="polite">
            {[...code].map((ch, i) => <span key={i}>{ch}</span>)}
          </div>
          <p className="access__left">
            {fmt(left)} left for {SHOP}. {note || 'Renew it and the old code stops at once.'}
          </p>
          <div className="access__actions">
            <button className="btn btn--primary" onClick={renew}>Renew this code</button>
            <button className="btn btn--white" onClick={tryOld}>Try the old code</button>
          </div>
        </div>
        <div className="access__qr">
          {qr && <img src={qr} alt="QR code for the sample shop link" />}
        </div>
      </div>

      <div className="access__chips" ref={chipsRef} aria-hidden="true">
        {CHIP_ICONS.map((d, i) => (
          <i key={i}>
            <svg viewBox="0 0 24 24" fill="none" stroke="#1a1a1a" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
          </i>
        ))}
      </div>
    </section>
  )
}
