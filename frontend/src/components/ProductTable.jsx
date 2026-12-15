/**
 * ProductTable — business owner's product list with sortable columns,
 * an in-stock toggle per row and a "most placed" bar for each product.
 * Author: Tayab (FA24-BSE-007)
 */
import { useMemo, useState } from 'react'
import { formatPKR } from '../data/catalog.js'
import { ProductThumb } from './ProductCard.jsx'
import './ProductTable.css'

const COLS = [
  { k: 'name', label: 'Product' },
  { k: 'price', label: 'Price' },
  { k: 'placements', label: 'Placed in rooms' },
  { k: 'views', label: '3D views' },
]

export default function ProductTable({ rows: initialRows }) {
  const [rows, setRows] = useState(initialRows)
  const [sort, setSort] = useState({ k: 'placements', dir: -1 })

  const sorted = useMemo(() => {
    const s = [...rows]
    s.sort((a, b) => (a[sort.k] > b[sort.k] ? 1 : a[sort.k] < b[sort.k] ? -1 : 0) * sort.dir)
    return s
  }, [rows, sort])

  const maxPlaced = Math.max(...rows.map((r) => r.placements), 1)
  const toggleSort = (k) => setSort((s) => ({ k, dir: s.k === k ? -s.dir : -1 }))
  const toggleStock = (id) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, inStock: !r.inStock } : r)))

  return (
    <div className="ptable card">
      <table>
        <thead>
          <tr>
            {COLS.map((c) => (
              <th key={c.k}>
                <button onClick={() => toggleSort(c.k)} className={sort.k === c.k ? 'is-on' : ''}>
                  {c.label} {sort.k === c.k ? (sort.dir === 1 ? '↑' : '↓') : ''}
                </button>
              </th>
            ))}
            <th><span className="ptable__th">In stock</span></th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.id} className={r.inStock ? '' : 'is-out'}>
              <td>
                <div className="ptable__product">
                  <span className="ptable__thumb"><ProductThumb model={r.model} color={r.color} /></span>
                  <span>
                    <strong>{r.name}</strong>
                    <small>{r.category}</small>
                  </span>
                </div>
              </td>
              <td>{formatPKR(r.price)}</td>
              <td>
                <div className="ptable__bar">
                  <span style={{ width: `${(r.placements / maxPlaced) * 100}%` }} />
                  <em>{r.placements}</em>
                </div>
              </td>
              <td>{r.views.toLocaleString()}</td>
              <td>
                <label className="ptable__switch">
                  <input type="checkbox" checked={r.inStock} onChange={() => toggleStock(r.id)} aria-label={`${r.name} in stock`} />
                  <span />
                </label>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
