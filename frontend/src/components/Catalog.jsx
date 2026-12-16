/**
 * Catalog — searchable, filterable, sortable product grid. Opens ProductModal on click.
 * Pass `shopId` to show a single shop's catalog (after a code is entered).
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 */
import { useMemo, useState } from 'react'
import { products, categories, shops } from '../data/catalog.js'
import ProductCard from './ProductCard.jsx'
import ProductModal from './ProductModal.jsx'
import './Catalog.css'

const SORTS = {
  featured: { label: 'Featured', fn: () => 0 },
  priceAsc: { label: 'Price: low to high', fn: (a, b) => a.price - b.price },
  priceDesc: { label: 'Price: high to low', fn: (a, b) => b.price - a.price },
  rating: { label: 'Top rated', fn: (a, b) => b.rating - a.rating },
}

export default function Catalog({ shopId = null }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const [shop, setShop] = useState(shopId ?? 'all')
  const [sort, setSort] = useState('featured')
  const [maxPrice, setMaxPrice] = useState(200000)
  const [viewing, setViewing] = useState(null)

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    return products
      .filter((p) => (shop === 'all' ? true : p.shop === shop))
      .filter((p) => category === 'All' || p.category === category)
      .filter((p) => p.price <= maxPrice)
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q))
      .sort(SORTS[sort].fn)
  }, [query, category, shop, sort, maxPrice])

  const reset = () => {
    setQuery('')
    setCategory('All')
    setMaxPrice(200000)
    setSort('featured')
    if (!shopId) setShop('all')
  }

  return (
    <div className="catalog">
      <div className="catalog__toolbar">
        <input
          className="input catalog__search"
          type="search"
          placeholder="Search sofas, lamps, tables…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search products"
        />
        {!shopId && (
          < select className="select" value={shop} onChange={(e) => setShop(e.target.value)} aria-label="Shop">
            <option value="all">All shops</option>
            {shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        <select className="select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
          {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>

      <div className="catalog__filters">
        <div className="catalog__chips" role="tablist" aria-label="Categories">
          {categories.map((c) => (
            <button key={c} role="tab" aria-selected={category === c} className={`chip ${category === c ? 'is-on' : ''}`} onClick={() => setCategory(c)}>
              {c}
            </button>
          ))}
        </div>
        <label className="catalog__range">
          <span>Up to Rs {maxPrice.toLocaleString('en-PK')}</span>
          <input type="range" min="5000" max="200000" step="5000" value={maxPrice} onChange={(e) => setMaxPrice(Number(e.target.value))} />
        </label>
      </div>

      <p className="catalog__count">{results.length} {results.length === 1 ? 'product' : 'products'}</p>

      {results.length > 0 ? (
        <div className="catalog__grid">
          {results.map((p) => <ProductCard key={p.id} product={p} onView={setViewing} />)}
        </div>
      ) : (
        <div className="catalog__empty card">
          <h3>No products match these filters</h3>
          <p>Try a different search or widen the price range.</p>
          <button className="btn btn--ghost btn--sm" onClick={reset}>Clear filters</button>
        </div>
      )}
  
      {viewing && <ProductModal product={viewing} onClose={() => setViewing(null)} />}
    </div>
  ) 
}
