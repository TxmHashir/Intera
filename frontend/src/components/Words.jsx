/**
 * Words — renders its text as per-word spans so headings can reveal word by word.
 * React owns the spans (no DOM mutation), so it is safe inside components that
 * re-render. The Motion runtime adds `.is-in` to the [data-words] wrapper when it
 * scrolls into view; motion.css animates the words. Under reduced motion nothing
 * is hidden.
 */
export default function Words({ children, className = '' }) {
  const text = String(children)
  let i = 0
  const parts = text.split(/(\s+)/).map((t, k) => {
    if (!t) return null
    if (!t.trim()) return t
    return (
      <span className="w" style={{ '--wi': i++ }} key={k}>{t}</span>
    )
  })
  return (
    <span className={`words ${className}`} data-words>{parts}</span>
  )
}
