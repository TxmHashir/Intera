/**
 * CodeEntry — customer-side form for unlocking a shop's catalog with its live code.
 * Six single-character boxes with auto-advance, paste support and validation.
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 */
import { useRef, useState } from 'react'
import { verifyCode, normalise } from '../utils/accessCode.js'
import './CodeEntry.css'

export default function CodeEntry({ onUnlock }) {
  const [chars, setChars] = useState(Array(6).fill(''))
  const [status, setStatus] = useState('idle') // idle | error
  const refs = useRef([])

  const setAt = (i, v) => {
    setStatus('idle')
    setChars((c) => c.map((x, j) => (j === i ? v : x)))
  }

  const handleChange = (i, e) => {
    const v = normalise(e.target.value).slice(-1)
    setAt(i, v)
    if (v && i < 5) refs.current[i + 1]?.focus()
  }

  const handleKey = (i, e) => {
    if (e.key === 'Backspace' && !chars[i] && i > 0) refs.current[i - 1]?.focus()
    if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus()
    if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus()
  }

  const handlePaste = (e) => {
    const text = normalise(e.clipboardData.getData('text')).slice(0, 6)
    if (!text) return
    e.preventDefault()
    setStatus('idle')
    setChars(Array.from({ length: 6 }, (_, i) => text[i] ?? ''))
    refs.current[Math.min(text.length, 5)]?.focus()
  }

  const submit = (e) => {
    e.preventDefault()
    const shopId = verifyCode(chars.join(''))
    if (shopId) onUnlock(shopId)
    else setStatus('error')
  }

  const complete = chars.every(Boolean)

  return (
    <form className="code-entry card" onSubmit={submit} noValidate>
      <h2>Enter shop code</h2>
      <p className="code-entry__sub">Ask the shop for its 6-character code. Codes change every minute.</p>

      <div className={`code-entry__boxes ${status === 'error' ? 'is-error' : ''}`} onPaste={handlePaste}>
        {chars.map((c, i) => (
          <span key={i} className="code-entry__slot">
            <input
              ref={(el) => (refs.current[i] = el)}
              value={c}
              onChange={(e) => handleChange(i, e)}
              onKeyDown={(e) => handleKey(i, e)}
              inputMode="text"
              autoComplete="one-time-code"
              aria-label={`Character ${i + 1}`}
              maxLength={2}
            />
            {i === 2 && <span className="code-entry__dash">–</span>}
          </span>
        ))}
      </div>

      {status === 'error' && <p className="field-error code-entry__error">That code isn't valid or has expired. Ask the shop for the current one.</p>}

      <button className="btn btn--accent code-entry__submit" type="submit" disabled={!complete}>
        Unlock catalog
      </button>
    </form>
  )
}
