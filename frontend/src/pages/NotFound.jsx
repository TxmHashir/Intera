/**
 * NotFound — 404 page.
 * Author: Tayab (FA24-BSE-007)
 */
import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <div className="container" style={{ textAlign: 'center', padding: '120px 0' }}>
      <span className="eyebrow">404</span>
      <h1 style={{ fontSize: 48 }}>This room is empty.</h1>
      <p style={{ color: 'var(--muted)' }}>The page you're looking for doesn't exist.</p>
      <Link to="/" className="btn btn--primary">Back to home</Link>
    </div>
  )
}
