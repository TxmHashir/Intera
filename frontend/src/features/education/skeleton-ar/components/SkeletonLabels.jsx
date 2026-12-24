/**
 * SkeletonLabels — HTML labels over the 3D skeleton. The visible, non-overlapping
 * set arrives from the engine every frame via an external store, so only this
 * overlay re-renders. Each chip shows the common name in bold with the scientific
 * name smaller underneath (shown once when the two are the same — spec §4).
 *
 * Author: Muhammad Hashir Javed
 */
import { useSyncExternalStore } from 'react'

export default function SkeletonLabels({ store, selectedName, onSelect }) {
  const labels = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return (
    <div className="har-labels" aria-hidden={labels.length === 0}>
      {labels.map((l) => (
        <div key={l.meshName} className="har-label" style={{ left: `${l.x}px`, top: `${l.y}px` }}>
          <button
            type="button"
            className={`har-label__chip skl-label__chip${selectedName === l.name ? ' is-active' : ''}`}
            onClick={() => onSelect(l.meshName)}
          >
            <span className="skl-label__name">{l.name}</span>
            {l.scientific && l.scientific !== l.name && (
              <span className="skl-label__sci">{l.scientific}</span>
            )}
          </button>
          <span className="har-label__line" />
          <span className="har-label__dot" />
        </div>
      ))}
    </div>
  )
}
