/**
 * Billing — the owner's plan, usage against their product limit, and plan
 * upgrades. Mirrors the reference dashboard/billing page: the plan catalogue and
 * entitlements come from the backend, and "Choose" starts a checkout through
 * whichever gateway the backend is configured with.
 *
 * When the manual (bank-transfer) provider is active, checkout redirects back
 * here with ?method=manual&plan=&reference=, and this page shows the transfer
 * instructions and the reference to quote.
 *
 * Author: Muhammad Hashir Javed
 */
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { billingApi } from '../api/endpoints.js'
import './Billing.css'

const STATUS_LABEL = {
  trialing: 'Trial',
  active: 'Active',
  past_due: 'Past due',
  canceled: 'Canceled',
  incomplete: 'Incomplete',
}

export default function Billing() {
  const [params] = useSearchParams()
  const [plans, setPlans] = useState([])
  const [purchasable, setPurchasable] = useState([])
  const [ent, setEnt] = useState(null)
  const [provider, setProvider] = useState('manual')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('') // planId currently being checked out

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [cat, mine] = await Promise.all([billingApi.plans(), billingApi.mine()])
      setPlans(cat.plans)
      setPurchasable(cat.purchasable)
      setEnt(mine.entitlements)
      setProvider(mine.provider)
    } catch (ex) {
      setError(ex.message || 'Could not load your billing details.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const choose = async (planId) => {
    setBusy(planId)
    setError('')
    try {
      const { redirectUrl } = await billingApi.checkout(planId)
      // Gateway (Safepay) → external hosted page. Manual → back here with
      // ?method=manual and the reference to quote.
      window.location.assign(redirectUrl)
    } catch (ex) {
      setError(ex.message || 'Could not start checkout.')
      setBusy('')
    }
  }

  // Manual bank-transfer confirmation screen (checkout return).
  const method = params.get('method')
  const pendingPlan = params.get('plan')
  const reference = params.get('reference')

  const purchasablePlans = plans.filter((p) => purchasable.includes(p.id))
  const limitLabel = ent?.productLimit == null ? 'Unlimited' : ent.productLimit
  const usagePct =
    ent?.productLimit == null || ent.productLimit === 0
      ? 0
      : Math.min(100, Math.round((ent.productCount / ent.productLimit) * 100))

  return (
    <div className="container billing">
      <header className="billing__head">
        <div>
          <span className="eyebrow">Billing</span>
          <h1>Plan &amp; usage</h1>
          <p>Manage the plan for your shop and see how much of it you’re using.</p>
        </div>
        <Link to="/dashboard" className="btn btn--ghost btn--sm">← Back to dashboard</Link>
      </header>

      {error && <p className="field-error" role="alert">{error}</p>}
      {loading && <p style={{ color: 'var(--muted)' }}>Loading…</p>}

      {method === 'manual' && (
        <div className="card billing__manual">
          <h2>Almost there — send a bank transfer</h2>
          <p>
            You chose the <strong>{planName(plans, pendingPlan)}</strong> plan. To activate it, send
            your payment by bank transfer and quote the reference below. Your plan is switched on as
            soon as the payment clears.
          </p>
          <dl className="billing__transfer">
            <div><dt>Reference</dt><dd><code>{reference || '—'}</code></dd></div>
            <div><dt>Plan</dt><dd>{planName(plans, pendingPlan)}</dd></div>
          </dl>
          <p className="billing__muted">
            Email your transfer receipt with this reference and we’ll confirm activation. (Bank
            details are shared on your invoice.)
          </p>
        </div>
      )}

      {ent && (
        <div className="card billing__current">
          <div className="billing__current-top">
            <div>
              <span className="billing__eyebrow">Current plan</span>
              <h2>{ent.plan.name}</h2>
            </div>
            <span className={`billing__status billing__status--${ent.status}`}>
              {STATUS_LABEL[ent.status] || ent.status}
            </span>
          </div>

          <div className="billing__usage">
            <div className="billing__usage-row">
              <span>Products</span>
              <span>{ent.productCount} / {limitLabel}</span>
            </div>
            {ent.productLimit != null && (
              <div className="billing__bar" aria-hidden="true">
                <div className="billing__bar-fill" style={{ width: `${usagePct}%` }} />
              </div>
            )}
            {!ent.canAddProduct && (
              <p className="billing__warn">
                You’ve reached your plan’s product limit. Upgrade to add more.
              </p>
            )}
          </div>

          {ent.renewsAt && (
            <p className="billing__muted">
              {ent.status === 'canceled' ? 'Access until' : 'Renews'}{' '}
              {new Date(ent.renewsAt).toLocaleDateString('en-PK', { dateStyle: 'medium' })}
            </p>
          )}
        </div>
      )}

      {!loading && (
        <>
          <h2 className="billing__plans-title">Plans</h2>
          <div className="billing__grid">
            {purchasablePlans.map((p) => {
              const current = ent?.plan?.id === p.id && ent?.status !== 'canceled'
              return (
                <article key={p.id} className={`billing__card ${current ? 'is-current' : ''}`}>
                  <h3>{p.name}</h3>
                  <div className="billing__price">{p.priceLabel}<span>/ month</span></div>
                  <p className="billing__blurb">{p.blurb}</p>
                  <ul>{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
                  <button
                    className={`btn ${current ? 'btn--ghost' : 'btn--primary'} btn--sm`}
                    disabled={current || busy === p.id}
                    onClick={() => choose(p.id)}
                  >
                    {current ? 'Current plan' : busy === p.id ? 'Starting…' : 'Choose ' + p.name}
                  </button>
                </article>
              )
            })}
          </div>
          <p className="billing__muted billing__provider-note">
            {provider === 'manual'
              ? 'Payments are by bank transfer, confirmed manually once received.'
              : 'Payments are processed securely by Safepay.'}
          </p>
        </>
      )}
    </div>
  )
}

function planName(plans, id) {
  return plans.find((p) => p.id === id)?.name || id || 'selected'
}
