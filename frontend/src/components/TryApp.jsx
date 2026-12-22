/**
 * TryApp (W6) — a landing teaser: a phone in front of a slowly moving wall of
 * product posters, with role tabs and screen buttons that flip between mock
 * owner and customer screens built from Intera's own components.
 */
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { deckCards, formatPKR } from '../data/deck.js'
import Words from './Words.jsx'
import './TryApp.css'

const SCREENS = {
  owner: [
    ['dashboard', 'Dashboard'],
    ['catalog', 'Catalog'],
    ['access', 'Access code'],
  ],
  customer: [
    ['code', 'Enter a code'],
    ['shop', 'Catalog'],
    ['item', 'Item'],
  ],
}
const CODE = 'K7M4QX'
const SHOP = 'Nest & Grain'
const hero = deckCards[0]

function StatusBar() {
  return (
    <div className="phone__sb" aria-hidden="true">
      <span>9:41</span>
      <span className="phone__sb-right">
        <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor"><rect y="7" width="3" height="5" rx="1" /><rect x="4" y="4.5" width="3" height="7.5" rx="1" /><rect x="8" y="2" width="3" height="10" rx="1" /><rect x="12" width="3" height="12" rx="1" /></svg>
        <svg width="24" height="12" viewBox="0 0 24 12" fill="none"><rect x="1" y="1" width="19" height="10" rx="3" stroke="currentColor" opacity=".5" /><rect x="3" y="3" width="14" height="6" rx="1.5" fill="currentColor" /><rect x="21.5" y="4" width="1.5" height="4" rx=".7" fill="currentColor" opacity=".5" /></svg>
      </span>
    </div>
  )
}

function Poster({ card, className = '' }) {
  return (
    <span className={`poster-card ${className}`} style={{ '--pc': card.color }}>
      <img src={card.img} alt="" />
    </span>
  )
}

function Screen({ role, screen }) {
  if (role === 'owner' && screen === 'dashboard') {
    return (
      <div className="phone__pad">
        <div className="phone__top"><strong>{SHOP}</strong></div>
        <h3 className="phone__h">Your shop is open.</h3>
        <div className="phone__lime">
          <small>Access code, 41:14 left</small>
          <div className="phone__code">{[...CODE].map((c, i) => <i key={i}>{c}</i>)}</div>
          <div className="two">
            <span className="btn btn--primary btn--sm btn--block">Renew</span>
            <span className="btn btn--white btn--sm btn--block">Show QR</span>
          </div>
        </div>
        <div className="two">
          <div className="phone__tile">
            <span className="phone__tile-stack">
              <Poster card={deckCards[1]} /><Poster card={deckCards[2]} /><Poster card={deckCards[0]} />
            </span>
            <strong>Catalog</strong>
            <small>5 on show, 1 hidden</small>
          </div>
          <div className="phone__tile phone__tile--accent">
            <span className="phone__big">18</span>
            <strong>Opened today</strong>
            <small>3 old codes refused</small>
          </div>
        </div>
      </div>
    )
  }
  if (role === 'owner' && screen === 'catalog') {
    return (
      <div className="phone__pad">
        <div className="phone__top"><strong>Catalog</strong></div>
        <h3 className="phone__h">5 on show, 1 hidden.</h3>
        {deckCards.slice(0, 5).map((c) => (
          <div className="phone__li" key={c.key}>
            <Poster card={c} className="phone__li-thumb" />
            <div><strong>{c.name}</strong><small>{formatPKR(c.price)}</small><br /><small className="phone__ok">3D and AR</small></div>
          </div>
        ))}
      </div>
    )
  }
  if (role === 'owner' && screen === 'access') {
    return (
      <div className="phone__pad phone__pad--lime">
        <div className="phone__top"><strong>Access code</strong></div>
        <div className="phone__code phone__code--center">{[...CODE].map((c, i) => <i key={i}>{c}</i>)}</div>
        <div className="phone__qr">
          <span className="phone__qr-box" aria-hidden="true" />
          Scan to open {SHOP}
        </div>
        <div className="phone__timer"><span>41:14</span><small>left of 1 hour</small></div>
        <span className="btn btn--primary btn--block">Renew</span>
      </div>
    )
  }
  if (role === 'customer' && screen === 'code') {
    return (
      <div className="phone__pad">
        <div className="phone__top"><strong>{SHOP}</strong></div>
        <h3 className="phone__h phone__h--big">Got a code? Step inside.</h3>
        <div className="phone__cells">{[...CODE].map((c, i) => <i key={i} className={i === 5 ? 'is-on' : ''}>{c}</i>)}</div>
        <p className="phone__muted">Type the code from the shop, or open the link they sent you. No account needed.</p>
        <span className="btn btn--primary btn--block">Open catalog</span>
        <span className="btn btn--soft btn--block">Use the live code</span>
      </div>
    )
  }
  if (role === 'customer' && screen === 'shop') {
    return (
      <div className="phone__pad">
        <div className="phone__top"><strong>{SHOP}</strong></div>
        <h3 className="phone__h">Pick a piece, then see it in your room.</h3>
        <div className="phone__grid">
          {deckCards.slice(0, 4).map((c) => (
            <div key={c.key} className="phone__grid-item">
              <Poster card={c} className="phone__grid-thumb"><span /></Poster>
              <span className="poster-card__ar phone__ar">AR</span>
              <strong>{c.name}</strong><small>{formatPKR(c.price)}</small>
            </div>
          ))}
        </div>
      </div>
    )
  }
  // customer item
  return (
    <div className="phone__item">
      <Poster card={hero} className="phone__item-hero" />
      <div className="phone__sheet">
        <h3 className="phone__h">{hero.name}</h3>
        <div className="phone__price">{formatPKR(hero.price)}</div>
        <p className="phone__muted">A curved chair in burnt orange boucle. It seats one and looks good from every side.</p>
        <span className="btn btn--primary btn--block">View in AR</span>
        <span className="btn btn--soft btn--block">Turn it in 3D</span>
      </div>
    </div>
  )
}

export default function TryApp() {
  const [role, setRole] = useState('owner')
  const [screen, setScreen] = useState('dashboard')
  const wallRef = useRef(null)

  const pickRole = (r) => { setRole(r); setScreen(SCREENS[r][0][0]) }

  // slow parallax on the poster wall
  useEffect(() => {
    const wall = wallRef.current
    if (!wall || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const cols = [...wall.children]
    let raf = 0
    const step = () => {
      const top = wall.getBoundingClientRect().top
      cols.forEach((c, i) => { c.style.transform = `translateY(${(i % 2 ? -1 : 1) * top * 0.06 - 40}px)` })
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [])

  const wallOrder = [...deckCards, ...deckCards, ...deckCards, ...deckCards]

  return (
    <section className="try" id="try" data-sec>
      <div className="try__side">
        <h2><Words>Go on, try both sides.</Words></h2>
        <p className="try__lead">Flip between the shop-owner app and the customer view. It's the same Intera, two jobs.</p>
        <div className="try__roles" role="tablist">
          <button role="tab" aria-selected={role === 'owner'} className={role === 'owner' ? 'is-on' : ''} onClick={() => pickRole('owner')}>Shop owner</button>
          <button role="tab" aria-selected={role === 'customer'} className={role === 'customer' ? 'is-on' : ''} onClick={() => pickRole('customer')}>Customer</button>
        </div>
        <div className="try__screens">
          {SCREENS[role].map(([id, label]) => (
            <button key={id} aria-current={screen === id} className={screen === id ? 'is-on' : ''} onClick={() => setScreen(id)}>{label}</button>
          ))}
        </div>
        <Link to="/access" className="btn btn--primary try__cta">Enter a real code</Link>
      </div>

      <div className="try__stage">
        <div className="try__wall" ref={wallRef} aria-hidden="true">
          {[0, 1, 2, 3].map((col) => (
            <div key={col} style={{ marginTop: col % 2 ? 0 : 60 }}>
              {[0, 1, 2, 3, 4].map((row) => {
                const card = wallOrder[(col * 5 + row) % wallOrder.length]
                return <Poster key={row} card={card} className="try__poster" />
              })}
            </div>
          ))}
        </div>
        <div className="try__phone">
          <div className="phone">
            <StatusBar />
            <div className="phone__scr" key={`${role}-${screen}`}>
              <Screen role={role} screen={screen} />
            </div>
            <span className="phone__home" aria-hidden="true" />
          </div>
        </div>
      </div>
    </section>
  )
}
