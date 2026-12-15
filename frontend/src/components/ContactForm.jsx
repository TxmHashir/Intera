/**
 * ContactForm — "book a demo" form for businesses, with validation and a success state.
 * Author: Wasif Ali Khan (FA24-BSE-019)
 */
import { useState } from 'react'
import './ContactForm.css'

const initial = { name: '', business: '', type: 'Furniture store', phone: '', message: '' }

export default function ContactForm() {
  const [v, setV] = useState(initial)
  const [errors, setErrors] = useState({})
  const [sent, setSent] = useState(false)

  const set = (k) => (e) => setV((s) => ({ ...s, [k]: e.target.value }))

  const submit = (e) => {
    e.preventDefault()
    const er = {}
    if (!v.name.trim()) er.name = 'Please enter your name.'
    if (!v.business.trim()) er.business = 'Please enter your business name.'
    if (!/^(\+92|0)3\d{2}[- ]?\d{7}$/.test(v.phone.trim())) er.phone = 'Use a Pakistani mobile number, e.g. 0312-3456789.'
    setErrors(er)
    if (Object.keys(er).length === 0) setSent(true)
  }

  return (
    <section className="section contact">
      <div className="container contact__grid">
        <div>
          <span className="eyebrow">Book a demo</span>
          <h2>Want your catalog in 3D?</h2>
          <p className="contact__lead">Tell us about your business and we'll call you to set up a free Starter account and model your first five products.</p>
          <ul className="contact__facts">
            <li><strong>Response time</strong> within one working day</li>
            <li><strong>Based in</strong> Abbottabad, Pakistan</li>
          </ul>
        </div>

        {sent ? (
          <div className="contact__done card">
            <h3>Thanks, {v.name.split(' ')[0]}!</h3>
            <p>We'll call {v.business} on {v.phone} to set up your demo.</p>
            <button className="btn btn--ghost btn--sm" onClick={() => { setV(initial); setSent(false) }}>Send another</button>
          </div>
        ) : (
          <form className="contact__form card" onSubmit={submit} noValidate>
            <div className="contact__row">
              <div className="field">
                <label htmlFor="c-name">Your name</label>
                <input id="c-name" className={`input ${errors.name ? 'input--error' : ''}`} value={v.name} onChange={set('name')} />
                {errors.name && <span className="field-error">{errors.name}</span>}
              </div>
              <div className="field">
                <label htmlFor="c-biz">Business name</label>
                <input id="c-biz" className={`input ${errors.business ? 'input--error' : ''}`} value={v.business} onChange={set('business')} />
                {errors.business && <span className="field-error">{errors.business}</span>}
              </div>
            </div>
            <div className="contact__row">
              <div className="field">
                <label htmlFor="c-type">Business type</label>
                <select id="c-type" className="select" value={v.type} onChange={set('type')}>
                  <option>Furniture store</option>
                  <option>Interior designer</option>
                  <option>Restaurant</option>
                  <option>Other</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="c-phone">Mobile number</label>
                <input id="c-phone" className={`input ${errors.phone ? 'input--error' : ''}`} value={v.phone} onChange={set('phone')} placeholder="0312-3456789" />
                {errors.phone && <span className="field-error">{errors.phone}</span>}
              </div>
            </div>
            <div className="field">
              <label htmlFor="c-msg">What do you sell? (optional)</label>
              <textarea id="c-msg" rows="3" className="input" value={v.message} onChange={set('message')} />
            </div>
            <button className="btn btn--primary" type="submit">Request a call</button>
          </form>
        )}
      </div>
    </section>
  )
}
