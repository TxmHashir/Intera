/**
 * CodeEntry — customer types (or pastes) a 10-character access code and is taken
 * to that product's AR view. Validity is decided by the backend at /v/:code.
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 */
import { useState } from 'react'
import { normaliseCode, isComplete, CODE_LENGTH } from '../utils/code.js'
import './CodeEntry.css'

export default function CodeEntry({ onSubmit }) {
  const [code, setCode] = useState('')
  const complete = isComplete(code)

  const submit = (e) => {
    e.preventDefault()
    if (complete) onSubmit(normaliseCode(code))
  }

  return (
    <form className="code-entry card" onSubmit={submit} noValidate>
      <h2>Enter your code</h2>
      <p className="code-entry__sub">
        Scan the shop’s QR, or type the {CODE_LENGTH}-character code they gave you.
      </p>

      <input
        className="code-entry__input"
        value={code}
        onChange={(e) => setCode(normaliseCode(e.target.value))}
        inputMode="text"
        autoComplete="one-time-code"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder="ABCD234XYZ"
        aria-label="Access code"
      />

      <button className="btn btn--accent code-entry__submit" type="submit" disabled={!complete}>
        View in your room
      </button>
    </form>
  )
}
