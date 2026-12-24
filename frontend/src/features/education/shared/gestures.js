/**
 * gestures.js — shared pointer gestures for the Education AR viewers (heart,
 * skeleton, …). One finger rotates, two fingers pinch-zoom AND drag to move the
 * model, double tap resets, a quick tap selects. Callbacks only report intent;
 * each engine applies them to its own userPivot (never the AR anchor).
 * The target element must have touch-action: none (set in CSS) so the browser
 * doesn't steal the gestures.
 *
 * Author: Muhammad Hashir Javed
 */
export function attachGestures(el, cb) {
  let dragging = false
  let lastX = 0
  let lastY = 0
  let pinchStart = 0
  let panX = 0 // last two-finger centroid, for drag-to-move
  let panY = 0
  let tap = null
  let lastTapAt = 0

  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
  const midX = (t) => (t[0].clientX + t[1].clientX) / 2
  const midY = (t) => (t[0].clientY + t[1].clientY) / 2

  const onTouchStart = (e) => {
    if (e.touches.length === 1) {
      dragging = true
      lastX = e.touches[0].clientX
      lastY = e.touches[0].clientY
      tap = { x: lastX, y: lastY, t: performance.now() }
    } else if (e.touches.length === 2) {
      dragging = false
      pinchStart = dist(e.touches)
      panX = midX(e.touches)
      panY = midY(e.touches)
      cb.onPinchStart?.()
      tap = null
    }
  }
  const onTouchMove = (e) => {
    if (e.touches.length === 2 && pinchStart) {
      e.preventDefault()
      // Two fingers do both at once: spread/pinch zooms, sliding moves the model.
      cb.onPinch?.(dist(e.touches) / pinchStart)
      const cx = midX(e.touches)
      const cy = midY(e.touches)
      cb.onPan?.(cx - panX, cy - panY)
      panX = cx
      panY = cy
    } else if (e.touches.length === 1 && dragging) {
      const t = e.touches[0]
      cb.onRotate?.(t.clientX - lastX, t.clientY - lastY)
      lastX = t.clientX
      lastY = t.clientY
      if (tap && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) > 10) tap = null
    }
  }
  const onTouchEnd = () => {
    dragging = false
    pinchStart = 0
    if (tap && performance.now() - tap.t < 300) fireTap(tap.x, tap.y)
    tap = null
  }

  const onMouseDown = (e) => {
    dragging = true
    lastX = e.clientX
    lastY = e.clientY
    tap = { x: e.clientX, y: e.clientY, t: performance.now() }
  }
  const onMouseMove = (e) => {
    if (!dragging) return
    cb.onRotate?.(e.clientX - lastX, e.clientY - lastY)
    lastX = e.clientX
    lastY = e.clientY
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 6) tap = null
  }
  const onMouseUp = (e) => {
    dragging = false
    if (tap && performance.now() - tap.t < 300) fireTap(e.clientX, e.clientY)
    tap = null
  }
  const onWheel = (e) => {
    // Desktop convenience: wheel = zoom (maps to the same pinch callback).
    e.preventDefault()
    cb.onPinchStart?.()
    cb.onPinch?.(e.deltaY < 0 ? 1.1 : 0.9)
  }

  function fireTap(x, y) {
    const now = performance.now()
    if (now - lastTapAt < 300) {
      cb.onDoubleTap?.()
      lastTapAt = 0
    } else {
      lastTapAt = now
      cb.onTap?.(x, y)
    }
  }

  el.addEventListener('touchstart', onTouchStart, { passive: true })
  el.addEventListener('touchmove', onTouchMove, { passive: false })
  el.addEventListener('touchend', onTouchEnd, { passive: true })
  el.addEventListener('mousedown', onMouseDown)
  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('mouseup', onMouseUp)
  el.addEventListener('wheel', onWheel, { passive: false })

  return function detach() {
    el.removeEventListener('touchstart', onTouchStart)
    el.removeEventListener('touchmove', onTouchMove)
    el.removeEventListener('touchend', onTouchEnd)
    el.removeEventListener('mousedown', onMouseDown)
    window.removeEventListener('mousemove', onMouseMove)
    window.removeEventListener('mouseup', onMouseUp)
    el.removeEventListener('wheel', onWheel)
  }
}
