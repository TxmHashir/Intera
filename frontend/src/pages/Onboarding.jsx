/**
 * Onboarding — a signed-in owner creates their one shop. Guarded by RequireAuth;
 * if they already have a shop, straight to the dashboard.
 * Author: Tayab (FA24-BSE-007)
 */
import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { shopApi } from '../api/endpoints.js'
import { shopFeatures } from '../utils/shopKind.js'
import '../components/AuthForm.css'

// Where an onboarded account belongs: education runs in its own section, every
// other kind lands on the business dashboard.
const homeFor = (shop) => (shopFeatures(shop).education ? '/education' : '/dashboard')

// Grouped so the chosen category also tells Intera which tools the account runs:
// the home group gets Room Studio + AR; the fashion group gets try-on; the
// education group gets the separate AR learning section (Human Heart, …).
// (see utils/shopKind.js — classification is by keyword, not list position.)
const CATEGORY_GROUPS = [
  {
    label: 'Furniture & home',
    options: [
      'Furniture store', 'Interior designer', 'Lighting store',
      'Home decor', 'Kitchen & bath', 'Office furniture',
    ],
  },
  {
    label: 'Fashion & accessories',
    options: [
      'Apparel & fashion', 'Eyewear & glasses', 'Jewellery', 'Footwear',
    ],
  },
  {
    label: 'Education',
    options: [
      'Education', 'School', 'University / college', 'Tutor / academy',
    ],
  },
]
const FIRST_CATEGORY = CATEGORY_GROUPS[0].options[0]

export default function Onboarding() {
  const { shop, setShop } = useAuth()
  const navigate = useNavigate()
  const [values, setValues] = useState({ name: '', category: FIRST_CATEGORY, contact: '' })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  if (shop) return <Navigate to={homeFor(shop)} replace />

  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    if (!values.name.trim()) { setError('Please enter your shop name.'); return }
    setSubmitting(true)
    setError('')
    try {
      const { shop } = await shopApi.create({
        name: values.name.trim(),
        category: values.category,
        contact: values.contact.trim() || undefined,
      })
      setShop(shop)
      navigate(homeFor(shop), { replace: true })
    } catch (ex) {
      setError(ex.message || 'Could not create your shop.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="container" style={{ display: 'grid', placeItems: 'center', padding: '64px 0 96px' }}>
      <form className="auth card" onSubmit={submit} noValidate>
        <span className="eyebrow">Welcome to Intera</span>
        <h2>Set up your shop</h2>
        <p className="auth__sub">This is the business customers see when they unlock your catalog.</p>

        <div className="field">
          <label htmlFor="name">Shop name</label>
          <input id="name" className="input" value={values.name} onChange={set('name')} placeholder="e.g. Oakline Furniture" />
        </div>

        <div className="field">
          <label htmlFor="category">Category</label>
          <select id="category" className="input" value={values.category} onChange={set('category')}>
            {CATEGORY_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.options.map((c) => <option key={c} value={c}>{c}</option>)}
              </optgroup>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="contact">Contact (optional)</label>
          <input id="contact" className="input" value={values.contact} onChange={set('contact')} placeholder="Phone, email or address" />
        </div>

        {error && <p className="field-error" role="alert">{error}</p>}

        <button className="btn btn--primary auth__submit" type="submit" disabled={submitting}>
          {submitting ? 'Creating…' : 'Create shop'}
        </button>
      </form>
    </div>
  )
}
