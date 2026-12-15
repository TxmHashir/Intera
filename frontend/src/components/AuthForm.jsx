/**
 * AuthForm — sign in / create account form with client-side validation.
 * Sends credentials to the Express API (POST /api/auth/login or /api/auth/register);
 * until the API is running it shows a local success message instead.
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 */
import { useState } from 'react'
import './AuthForm.css'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function validate(mode, v) {
  const e = {}
  if (mode === 'register' && v.name.trim().length < 3) e.name = 'Enter your full name (at least 3 characters).'
  if (!EMAIL.test(v.email)) e.email = 'Enter a valid email address.'
  if (v.password.length < 8) e.password = 'Password must be at least 8 characters.'
  else if (mode === 'register' && !(/[0-9]/.test(v.password) && /[A-Za-z]/.test(v.password)))
    e.password = 'Use letters and at least one number.'
  if (mode === 'register' && v.confirm !== v.password) e.confirm = 'Passwords do not match.'
  return e
}

export default function AuthForm() {
  const [mode, setMode] = useState('login') // login | register
  const [role, setRole] = useState('customer')
  const [values, setValues] = useState({ name: '', email: '', password: '', confirm: '' })
  const [touched, setTouched] = useState({})
  const [done, setDone] = useState(false)
  const [showPw, setShowPw] = useState(false)

  const errors = validate(mode, values)
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }))
  const blur = (k) => () => setTouched((t) => ({ ...t, [k]: true }))
  const err = (k) => touched[k] && errors[k]

  const submit = (e) => {
    e.preventDefault()
    setTouched({ name: true, email: true, password: true, confirm: true })
    if (Object.keys(errors).length) return
    // fetch(`/api/auth/${mode}`, { method: 'POST', body: JSON.stringify({ ...values, role }) })
    setDone(true)
  }

  if (done) {
    return (
      <div className="auth card">
        <h2>{mode === 'login' ? 'Welcome back' : 'Account created'}</h2>
        <p className="auth__sub">
          Signed in as <strong>{values.email}</strong> ({role === 'business' ? 'business owner' : 'customer'}).
        </p>
        <button className="btn btn--ghost" onClick={() => { setDone(false); setValues({ name: '', email: '', password: '', confirm: '' }); setTouched({}) }}>
          Sign out
        </button>
      </div>
    )
  }

  return (
    <form className="auth card" onSubmit={submit} noValidate>
      <div className="auth__tabs" role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'is-on' : ''} onClick={() => setMode('login')}>Sign in</button>
        <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'is-on' : ''} onClick={() => setMode('register')}>Create account</button>
      </div>

      <h2>{mode === 'login' ? 'Sign in to Intera' : 'Create your account'}</h2>

      {mode === 'register' && (
        <div className="auth__roles">
          {[['customer', 'I’m shopping'], ['business', 'I own a business']].map(([k, label]) => (
            <label key={k} className={`auth__role ${role === k ? 'is-on' : ''}`}>
              <input type="radio" name="role" value={k} checked={role === k} onChange={() => setRole(k)} />
              {label}
            </label>
          ))}
        </div>
      )}

      {mode === 'register' && (
        <div className="field">
          <label htmlFor="name">Full name</label>
          <input id="name" className={`input ${err('name') ? 'input--error' : ''}`} value={values.name} onChange={set('name')} onBlur={blur('name')} />
          {err('name') && <span className="field-error">{errors.name}</span>}
        </div>
      )}

      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" type="email" className={`input ${err('email') ? 'input--error' : ''}`} value={values.email} onChange={set('email')} onBlur={blur('email')} placeholder="you@example.com" />
        {err('email') && <span className="field-error">{errors.email}</span>}
      </div>

      <div className="field">
        <label htmlFor="password">Password</label>
        <div className="auth__pw">
          <input id="password" type={showPw ? 'text' : 'password'} className={`input ${err('password') ? 'input--error' : ''}`} value={values.password} onChange={set('password')} onBlur={blur('password')} />
          <button type="button" onClick={() => setShowPw((s) => !s)}>{showPw ? 'Hide' : 'Show'}</button>
        </div>
        {err('password') && <span className="field-error">{errors.password}</span>}
      </div>

      {mode === 'register' && (
        <div className="field">
          <label htmlFor="confirm">Confirm password</label>
          <input id="confirm" type="password" className={`input ${err('confirm') ? 'input--error' : ''}`} value={values.confirm} onChange={set('confirm')} onBlur={blur('confirm')} />
          {err('confirm') && <span className="field-error">{errors.confirm}</span>}
        </div>
      )}

      <button className="btn btn--primary auth__submit" type="submit">
        {mode === 'login' ? 'Sign in' : 'Create account'}
      </button>
    </form>
  )
}
