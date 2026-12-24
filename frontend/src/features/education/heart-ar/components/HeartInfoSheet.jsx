/**
 * HeartInfoSheet — bottom sheet shown when a label or part is tapped. It shows
 * the part's name and its description, using the text exactly as written in
 * heart-labels.ts (no added or invented facts — spec §4).
 *
 * Author: Muhammad Hashir Javed
 */
export default function HeartInfoSheet({ info, onClose }) {
  if (!info) return null
  return (
    <div className="har-sheet" role="dialog" aria-label={info.name}>
      <button type="button" className="har-sheet__close" onClick={onClose} aria-label="Close">×</button>
      <h3 className="har-sheet__title">{info.name}</h3>
      <p className="har-sheet__does">{info.text}</p>
    </div>
  )
}
