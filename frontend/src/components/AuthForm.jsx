/**
 * AuthForm — sign in / create a business account against the Express API.
 * Intera accounts belong to shop owners; customers browse via an access code
 * and need no account (the access-code model).
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 */
import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import './AuthForm.css'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function validate(mode, v) {
  const e = {}
  if (!EMAIL.test(v.email)) e.email = 'Enter a valid email address.'
  if (v.password.length < 8) e.password = 'Password must be at least 8 characters.'
  if (mode === 'register' && v.confirm !== v.password) e.confirm = 'Passwords do not match.'
  return e
}

export default function AuthForm() {
  const { login, register } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const redirectTo = location.state?.from || '/dashboard'

  const [mode, setMode] = useState('login') // login | register
  const [values, setValues] = useState({ email: '', password: '', confirm: '' })
  const [touched, setTouched] = useState({})
  const [showPw, setShowPw] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [serverError, setServerError] = useState('')

  const errors = validate(mode, values)
  const set = (k) => (e) => { setValues((v) => ({ ...v, [k]: e.target.value })); setServerError('') }
  const blur = (k) => () => setTouched((t) => ({ ...t, [k]: true }))
  const err = (k) => touched[k] && errors[k]

  const switchMode = (m) => { setMode(m); setTouched({}); setServerError('') }

  const submit = async (e) => {
    e.preventDefault()
    setTouched({ email: true, password: true, confirm: true })
    if (Object.keys(errors).length) return
    setSubmitting(true)
    setServerError('')
    try {
      const { shop } = mode === 'login'
        ? await login(values.email, values.password)
        : await register(values.email, values.password)
      navigate(shop ? redirectTo : '/onboarding', { replace: true })
    } catch (ex) {
      setServerError(ex.message || 'Something went wrong. Try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className={`auth card ${serverError ? 'shake' : ''}`} onSubmit={submit} noValidate>
      <div className="auth__tabs" role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'is-on' : ''} onClick={() => switchMode('login')}>Sign in</button>
        <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'is-on' : ''} onClick={() => switchMode('register')}>Create account</button>
      </div>

      <h2>{mode === 'login' ? 'Sign in to Intera' : 'Create your business account'}</h2>
      <p className="auth__sub">
        {mode === 'login'
          ? 'Manage your 3D catalog and share codes.'
          : 'Set up your shop and start building an interactive catalog.'}
      </p>

      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" type="email" className={`input ${err('email') ? 'input--error' : ''}`} value={values.email} onChange={set('email')} onBlur={blur('email')} placeholder="you@example.com" autoComplete="email" />
        {err('email') && <span className="field-error">{errors.email}</span>}
      </div>

      <div className="field">
        <label htmlFor="password">Password</label>
        <div className="auth__pw">
          <input id="password" type={showPw ? 'text' : 'password'} className={`input ${err('password') ? 'input--error' : ''}`} value={values.password} onChange={set('password')} onBlur={blur('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          <button type="button" onClick={() => setShowPw((s) => !s)}>{showPw ? 'Hide' : 'Show'}</button>
        </div>
        {err('password') && <span className="field-error">{errors.password}</span>}
      </div>

      {mode === 'register' && (
        <div className="field">
          <label htmlFor="confirm">Confirm password</label>
          <input id="confirm" type="password" className={`input ${err('confirm') ? 'input--error' : ''}`} value={values.confirm} onChange={set('confirm')} onBlur={blur('confirm')} autoComplete="new-password" />
          {err('confirm') && <span className="field-error">{errors.confirm}</span>}
        </div>
      )}

      {serverError && <p className="field-error" role="alert">{serverError}</p>}

      <button className="btn btn--primary auth__submit" type="submit" disabled={submitting}>
        {submitting ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
      </button>
    </form>
  )
}
