/**
 * SkeletonInfoSheet — bottom sheet shown when a bone is tapped or a joint plays.
 * Bones show the common name with the scientific name beneath; joints show the
 * joint name and its type. All text is used exactly as written in the data files
 * (no invented facts — spec §4).
 *
 * Author: Muhammad Hashir Javed
 */
export default function SkeletonInfoSheet({ info, onClose }) {
  if (!info) return null
  return (
    <div className="har-sheet" role="dialog" aria-label={info.name}>
      <button type="button" className="har-sheet__close" onClick={onClose} aria-label="Close">×</button>
      <h3 className="har-sheet__title">{info.name}</h3>
      {info.scientific && info.scientific !== info.name && (
        <p className="skl-sheet__sci">{info.scientific}</p>
      )}
      {info.type && <p className="skl-sheet__type">{info.type}</p>}
      <p className="har-sheet__does">{info.text}</p>
    </div>
  )
}
