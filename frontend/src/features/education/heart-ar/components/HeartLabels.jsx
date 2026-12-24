/**
 * HeartLabels — HTML labels over the 3D heart. Positions (already filtered to
 * the visible, non-overlapping set) arrive from the engine every frame via an
 * external store, so only this overlay re-renders — not the whole AR page. Each
 * label is a tappable chip joined to its anatomical point by a thin leader line.
 *
 * Author: Muhammad Hashir Javed
 */
import { useSyncExternalStore } from 'react'

export default function HeartLabels({ store, selectedName, onSelect }) {
  const labels = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return (
    <div className="har-labels" aria-hidden={labels.length === 0}>
      {labels.map((l) => (
        <div key={l.name} className="har-label" style={{ left: `${l.x}px`, top: `${l.y}px` }}>
          <button
            type="button"
            className={`har-label__chip${selectedName === l.name ? ' is-active' : ''}`}
            onClick={() => onSelect(l.name)}
          >
            {l.name}
          </button>
          <span className="har-label__line" />
          <span className="har-label__dot" />
        </div>
      ))}
    </div>
  )
}
