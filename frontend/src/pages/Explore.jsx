/**
 * Explore page — public catalog from all partner shops.
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 */
import Catalog from '../components/Catalog.jsx'
import Words from '../components/Words.jsx'

export default function Explore() {
  return (
    <div className="container">
      <header className="page-head">
        <span className="eyebrow">Explore</span>
        <h1><Words>Every piece, in 3D.</Words></h1>
        <p>Browse products from partner shops. Open any item to turn it around, change its finish, and place it in your room.</p>
      </header>
      <Catalog />
      <div style={{ height: 64 }} />
    </div>
  )
}
