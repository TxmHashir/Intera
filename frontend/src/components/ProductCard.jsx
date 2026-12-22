/**
 * ProductCard — catalog tile with a flat illustration of the product, price and actions.
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 */
import { formatPKR, shopName } from '../data/catalog.js'
import './ProductCard.css'

/** Simple flat front-view drawings so the grid needs no 3D canvas per card. */
export function ProductThumb({ model, color }) {
  const wood = '#5a4430'
  const shapes = {
    sofa: (
      <>
        <rect x="18" y="44" width="84" height="22" rx="6" fill={color} />
        <rect x="24" y="30" width="72" height="20" rx="6" fill={color} opacity="0.85" />
        <rect x="12" y="38" width="14" height="28" rx="5" fill={color} />
        <rect x="94" y="38" width="14" height="28" rx="5" fill={color} />
        <rect x="20" y="66" width="4" height="8" fill={wood} /><rect x="96" y="66" width="4" height="8" fill={wood} />
      </>
    ),
    chair: (
      <>
        <rect x="42" y="22" width="36" height="30" rx="5" fill={color} />
        <rect x="38" y="50" width="44" height="10" rx="3" fill={color} />
        <rect x="42" y="60" width="4" height="18" fill={wood} /><rect x="74" y="60" width="4" height="18" fill={wood} />
      </>
    ),
    table: (
      <>
        <rect x="20" y="40" width="80" height="7" rx="2" fill={color} />
        <rect x="26" y="47" width="5" height="28" fill={wood} /><rect x="89" y="47" width="5" height="28" fill={wood} />
        <rect x="28" y="64" width="64" height="4" fill={color} opacity="0.7" />
      </>
    ),
    lamp: (
      <>
        <path d="M48 16 h24 l8 20 h-40z" fill={color} />
        <rect x="58" y="36" width="4" height="38" fill="#2a2a2a" />
        <rect x="48" y="74" width="24" height="4" rx="2" fill="#2a2a2a" />
      </>
    ),
    shelf: (
      <>
        <rect x="34" y="12" width="52" height="66" fill="none" stroke={color} strokeWidth="5" />
        <rect x="34" y="32" width="52" height="4" fill={color} /><rect x="34" y="54" width="52" height="4" fill={color} />
        <rect x="42" y="18" width="7" height="14" fill="#c8643c" /><rect x="51" y="20" width="6" height="12" fill="#3e4a6b" />
        <rect x="66" y="40" width="10" height="14" fill="#e8c9a0" />
      </>
    ),
    bed: (
      <>
        <rect x="14" y="28" width="10" height="46" rx="2" fill={color} />
        <rect x="22" y="48" width="86" height="18" rx="4" fill="#f1ede4" stroke="#d7cdbb" />
        <rect x="56" y="44" width="52" height="16" rx="4" fill={color} />
        <rect x="28" y="40" width="22" height="10" rx="4" fill="#fff" stroke="#d7cdbb" />
        <rect x="22" y="66" width="86" height="8" fill="#8a6a4f" />
      </>
    ),
    plant: (
      <>
        <circle cx="52" cy="30" r="12" fill={color} /><circle cx="68" cy="24" r="13" fill={color} opacity="0.85" />
        <circle cx="62" cy="40" r="12" fill={color} opacity="0.9" />
        <path d="M46 52 h28 l-4 24 h-20z" fill="#d8cbb6" />
      </>
    ),
    rug: (
      <>
        <rect x="14" y="30" width="92" height="40" rx="2" fill={color} />
        <rect x="22" y="36" width="76" height="28" fill="#e8c9a0" />
        <rect x="30" y="42" width="60" height="16" fill={color} />
      </>
    ),
  }
  return (
    <svg viewBox="0 0 120 90" className="product-thumb" aria-hidden="true">
      {shapes[model] ?? shapes.chair}
    </svg>
  )
}

export default function ProductCard({ product, onView }) {
  return (
    <article className="product-card card tilt" style={{ '--pc': product.color }}>
      <button className="product-card__media" onClick={() => onView(product)} aria-label={`View ${product.name} in 3D`}>
        <ProductThumb model={product.model} color={product.color} />
        <span className="product-card__3d">3D</span>
      </button>
      <div className="product-card__body">
        <span className="product-card__shop">{shopName(product.shop)}</span>
        <h3>{product.name}</h3>
        <div className="product-card__meta">
          <strong>{formatPKR(product.price)}</strong>
          <span>★ {product.rating}</span>
        </div>
      </div>
    </article>
  )
}
