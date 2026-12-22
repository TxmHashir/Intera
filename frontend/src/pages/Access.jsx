/**
 * Access page — a customer enters a shop's access code (or scans its QR) to open
 * that product in AR. No account needed; the code is the credential.
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 */
import { useNavigate } from 'react-router-dom'
import CodeEntry from '../components/CodeEntry.jsx'
import Words from '../components/Words.jsx'

export default function Access() {
  const navigate = useNavigate()
  return (
    <div className="container" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 48, alignItems: 'center', padding: '64px 0 96px' }}>
      <div>
        <span className="eyebrow">For customers</span>
        <h1 style={{ fontSize: 'clamp(34px, 4vw, 52px)' }}><Words>See it in your space</Words></h1>
        <p style={{ color: 'var(--muted)', fontSize: 17, maxWidth: 460 }}>
          Shops on Intera hand you a short code or a QR for a piece you’re eyeing. Enter it here to drop
          that product, full size, into your own room — no app to install.
        </p>
        <p style={{ fontSize: 13.5, color: 'var(--muted)' }}>
          The code opens one product for a limited time, and can be renewed if it runs out.
        </p>
      </div>
      <CodeEntry onSubmit={(code) => navigate(`/v/${code}`)} />
    </div>
  )
}
