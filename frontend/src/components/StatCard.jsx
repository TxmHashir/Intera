/**
 * StatCard — dashboard metric tile with change indicator and mini sparkline.
 * Author: Tayab (FA24-BSE-007)
 */
import './StatCard.css'

export default function StatCard({ label, value, change, series = [] }) {
  const up = change >= 0
  const max = Math.max(...series, 1)
  const min = Math.min(...series, 0)
  const pts = series
    .map((v, i) => `${(i / Math.max(series.length - 1, 1)) * 100},${28 - ((v - min) / (max - min || 1)) * 26}`)
    .join(' ')

  return (
    <div className="stat card">
      <span className="stat__label">{label}</span>
      <div className="stat__row">
        <strong className="stat__value">{value}</strong>
        <span className={`stat__change ${up ? 'is-up' : 'is-down'}`}>{up ? '▲' : '▼'} {Math.abs(change)}%</span>
      </div>
      {series.length > 1 && (
        <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="stat__spark" aria-hidden="true">
          <polyline points={pts} fill="none" stroke={up ? '#3d7a4f' : '#b23a2b'} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </div>    
  )
}
