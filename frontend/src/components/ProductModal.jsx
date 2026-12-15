/**
 * ProductModal — product detail dialog with a rotatable 3D preview and colour options.
 * Author: Muhammad Shayan Hassan (FA24-BSE-024)
 */
import { Suspense, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Canvas } from '@react-three/fiber'
import { OrbitControls, ContactShadows } from '@react-three/drei'
import FurnitureModel from './FurnitureModel.jsx'
import { formatPKR, shopName } from '../data/catalog.js'
import './ProductModal.css'

const FINISHES = ['#6d7f6a', '#c8643c', '#3e4a6b', '#b9b1a3', '#2f3b35']

export default function ProductModal({ product, onClose }) {
  const [color, setColor] = useState(product.color)

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  const big = ['sofa', 'bed', 'rug'].includes(product.model)

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={product.name} onClick={onClose}>
      <div className="modal__panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal__viewer">
          <Canvas shadows dpr={[1, 2]} camera={{ position: big ? [2.6, 2, 3.2] : [1.6, 1.3, 2], fov: 40 }}>
            <color attach="background" args={['#efe7da']} />
            <ambientLight intensity={0.6} />
            <directionalLight position={[3, 5, 2]} intensity={1.5} castShadow />
            <Suspense fallback={null}>
              <FurnitureModel type={product.model} color={color} />
              <ContactShadows opacity={0.4} scale={6} blur={2} far={2} />
            </Suspense>
            <OrbitControls autoRotate autoRotateSpeed={1.2} enablePan={false} target={[0, 0.4, 0]} />
          </Canvas>
          <span className="modal__hint">Drag to rotate · scroll to zoom</span>
        </div>

        <div className="modal__info">
          <button className="modal__close" onClick={onClose} aria-label="Close">×</button>
          <span className="tag">{product.category}</span>
          <h2>{product.name}</h2>
          <p className="modal__shop">Sold by {shopName(product.shop)}</p>
          <div className="modal__price">{formatPKR(product.price)}</div>

          <dl className="modal__specs">
            <div><dt>Dimensions</dt><dd>{product.dims}</dd></div>
            <div><dt>Rating</dt><dd>★ {product.rating} / 5</dd></div>
          </dl>

          <span className="modal__label">Finish</span>
          <div className="modal__finishes">
            {[product.color, ...FINISHES.filter((c) => c !== product.color)].map((c) => (
              <button key={c} aria-label={`Finish ${c}`} className={`swatch ${color === c ? 'is-on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} />
            ))}
          </div>

          <div className="modal__actions">
            <Link to={`/studio?item=${product.id}`} className="btn btn--accent">Place in my room</Link>
            <button className="btn btn--ghost" onClick={onClose}>Back to catalog</button>
          </div>
        </div>
      </div>
    </div>
  )
}
