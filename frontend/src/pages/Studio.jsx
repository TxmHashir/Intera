/**
 * Studio (Room Studio) — place, move, rotate, recolour and swap furniture in a 3D room.
 * Author: Muhammad Hashir Javed (FA24-BSE-034)
 */
import { useMemo, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import RoomScene, { ROOM } from '../components/RoomScene.jsx'
import { products, formatPKR } from '../data/catalog.js'
import './Studio.css'

const WALLS = ['#efe7da', '#dfe5dc', '#e9d8cc', '#d8dde6']
const FLOORS = ['#c9a77f', '#a27b57', '#d9cdb8', '#7b6a5a']
const SWATCHES = ['#6d7f6a', '#c8643c', '#3e4a6b', '#b9b1a3', '#2f3b35', '#d9b26f']

let uidCounter = 1
const makeItem = (p, x = 0, z = 0) => ({ uid: `i${uidCounter++}`, productId: p.id, name: p.name, model: p.model, color: p.color, price: p.price, category: p.category, x, z, rot: 0 })

const clamp = (v, lim) => Math.max(-lim, Math.min(lim, v))

const starterRoom = () => [
  makeItem(products.find((p) => p.id === 'p8'), 0, 0.4),
  makeItem(products.find((p) => p.id === 'p1'), 0, -1.6),
  makeItem(products.find((p) => p.id === 'p3'), 0, 0.3),
  makeItem(products.find((p) => p.id === 'p4'), -2.3, -1.9),
  makeItem(products.find((p) => p.id === 'p7'), 2.3, -1.9),
]

export default function Studio() {
  const [params] = useSearchParams()
  const [items, setItems] = useState(() => {
    const start = starterRoom()
    const extra = products.find((p) => p.id === params.get('item'))
    return extra ? [...start, makeItem(extra, 1.6, 1.2)] : start
  })
  const [selectedId, setSelectedId] = useState(() => (params.get('item') ? items?.at?.(-1)?.uid : null) ?? null)
  const [wall, setWall] = useState(WALLS[0])
  const [floor, setFloor] = useState(FLOORS[0])

  const selected = items.find((i) => i.uid === selectedId)
  const total = useMemo(() => items.reduce((s, i) => s + i.price, 0), [items])
  const swapOptions = selected ? products.filter((p) => p.category === selected.category && p.id !== selected.productId) : []

  const update = (uid, patch) => setItems((list) => list.map((i) => (i.uid === uid ? { ...i, ...patch } : i)))

  const add = (p) => {
    const item = makeItem(p, (Math.random() - 0.5) * 2, 1 + Math.random())
    setItems((list) => [...list, item])
    setSelectedId(item.uid)
  }
  const move = (uid, x, z) => update(uid, { x: clamp(x, ROOM.width / 2 - 0.4), z: clamp(z, ROOM.depth / 2 - 0.4) })
  const nudge = (dx, dz) => selected && move(selected.uid, selected.x + dx, selected.z + dz)
  const rotate = () => selected && update(selected.uid, { rot: selected.rot + Math.PI / 4 })
  const remove = () => {
    if (!selected) return
    setItems((list) => list.filter((i) => i.uid !== selected.uid))
    setSelectedId(null)
  }
  const swap = (p) => update(selected.uid, { productId: p.id, name: p.name, model: p.model, color: p.color, price: p.price })

  return (
    <div className="studio">
      <aside className="studio__panel">
        <div className="studio__section">
          <h1 className="studio__title">Room Studio</h1>
          <p className="studio__hint">Click a piece to select it, then click anywhere on the floor to move it. Drag to orbit the room.</p>
        </div>

        <div className="studio__section">
          <h3>Add to room</h3>
          <div className="studio__catalog">
            {products.map((p) => (
              <button key={p.id} className="studio__add" onClick={() => add(p)} title={`Add ${p.name}`}>
                <span className="studio__dot" style={{ background: p.color }} />
                <span className="studio__add-name">{p.name}</span>
                <span className="studio__plus">+</span>
              </button>
            ))}
          </div>
        </div>

        <div className="studio__section">
          <h3>Walls & floor</h3>
          <div className="studio__swatches">
            {WALLS.map((c) => (
              <button key={c} aria-label={`Wall ${c}`} className={`swatch ${wall === c ? 'is-on' : ''}`} style={{ background: c }} onClick={() => setWall(c)} />
            ))}
            <span className="studio__divider" />
            {FLOORS.map((c) => (
              <button key={c} aria-label={`Floor ${c}`} className={`swatch ${floor === c ? 'is-on' : ''}`} style={{ background: c }} onClick={() => setFloor(c)} />
            ))}
          </div>
        </div>
      </aside>

      <section className="studio__stage">
        <RoomScene items={items} selectedId={selectedId} onSelect={setSelectedId} onMove={move} wallColor={wall} floorColor={floor} />

        <div className="studio__summary">
          <div>
            <span className="studio__summary-label">{items.length} pieces in room</span>
            <strong>{formatPKR(total)}</strong>
          </div>
          <Link to="/explore" className="btn btn--accent btn--sm">Request quote</Link>
        </div>

        {selected && (
          <div className="studio__inspector card">
            <div className="studio__inspector-head">
              <div>
                <span className="tag">{selected.category}</span>
                <h4>{selected.name}</h4>
                <span className="studio__price">{formatPKR(selected.price)}</span>
              </div>
              <button className="studio__close" onClick={() => setSelectedId(null)} aria-label="Deselect">×</button>
            </div>

            <div className="studio__controls">
              <div className="studio__pad">
                <button onClick={() => nudge(0, -0.25)} aria-label="Move back">↑</button>
                <button onClick={() => nudge(-0.25, 0)} aria-label="Move left">←</button>
                <button onClick={rotate} aria-label="Rotate">⟳</button>
                <button onClick={() => nudge(0.25, 0)} aria-label="Move right">→</button>
                <button onClick={() => nudge(0, 0.25)} aria-label="Move forward">↓</button>
              </div>
              <div className="studio__colors">
                <span className="studio__summary-label">Finish</span>
                <div className="studio__swatches">
                  {SWATCHES.map((c) => (
                    <button key={c} aria-label={`Colour ${c}`} className={`swatch ${selected.color === c ? 'is-on' : ''}`} style={{ background: c }} onClick={() => update(selected.uid, { color: c })} />
                  ))}
                </div>
              </div>
            </div>

            {swapOptions.length > 0 && (
              <div className="studio__swap">
                <span className="studio__summary-label">Swap for</span>
                {swapOptions.map((p) => (
                  <button key={p.id} className="btn btn--ghost btn--sm" onClick={() => swap(p)}>{p.name}</button>
                ))}
              </div>
            )}

            <button className="studio__remove" onClick={remove}>Remove from room</button>
          </div>
        )}
      </section>
    </div>
  )
}
