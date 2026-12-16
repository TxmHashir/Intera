/**
 * AccessCode — shown to a shop owner. Displays the shop's current time-limited code,
 * a countdown ring, and a one-tap "Renew now" button that invalidates the old code.
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 */
import { useEffect, useState } from 'react'
import { codeFor, currentWindow, secondsLeft, WINDOW_SECONDS } from '../utils/accessCode.js'
import './AccessCode.css'

export default function AccessCode({ shopId = 'nest', shopName = 'Nest & Grain Interiors' }) {
  const [now, setNow] = useState(Date.now())
  const [salt, setSalt] = useState(0)
  const [copied, setCopied] = useState(false)
  const win = currentWindow(now)

  // tick every second
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  // a new window starts → reset any early renewals
  useEffect(() => {
    setSalt(0)
  }, [win])

  const code = codeFor(shopId, win, salt)
  const left = secondsLeft(now)
  const pct = left / WINDOW_SECONDS
  const R = 34
  const C = 2 * Math.PI * R

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard not available (e.g. http) — ignore */
    }
  }

  return (
    <div className="access-code card">
      <div className="access-code__head">
        <div>
          <span className="eyebrow">Live access code</span>
          <h3>{shopName}</h3>
        </div>
        <svg width="84" height="84" viewBox="0 0 84 84" className="access-code__ring" aria-label={`${left} seconds left`}>
          <circle cx="42" cy="42" r={R} fill="none" stroke="#e5dccd" strokeWidth="6" />
          <circle
            cx="42" cy="42" r={R} fill="none"
            stroke={left <= 10 ? '#b23a2b' : '#c8643c'} strokeWidth="6" strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={C * (1 - pct)}
            transform="rotate(-90 42 42)"
            style={{ transition: 'stroke-dashoffset 0.9s linear' }}
          />
          <text x="42" y="47" textAnchor="middle" fontSize="16" fontWeight="600" fill="#1f2a24">{left}s</text>
        </svg>
      </div>

      <div className="access-code__code" aria-live="polite">{code}</div>
      <p className="access-code__note">
        Customers type this code on <strong>Intera → Enter Code</strong> to open your catalog. It changes every {WINDOW_SECONDS} seconds, so a
        shared screenshot stops working on its own.
      </p>

      <div className="access-code__actions">
        <button className="btn btn--primary btn--sm" onClick={() => setSalt((s) => Math.min(s + 1, 9))} disabled={salt >= 9}>
          Renew now
        </button>
        <button className="btn btn--ghost btn--sm" onClick={copy}>{copied ? 'Copied ✓' : 'Copy code'}</button>
      </div>
    </div>
  )
}
