/**
 * labels.js — turns HEART_LABELS into per-frame screen positions. Each label's
 * `anchor` is in its mesh's LOCAL space, so projecting mesh.localToWorld(anchor)
 * makes the label follow its part when the heart is pulled apart (spec §4).
 *
 * Rules implemented here:
 *   • `inside` labels (septum, valves) show only when the heart is pulled apart
 *     (>0.3), cut open, or see-through.
 *   • a label whose anchor faces away from the camera is hidden.
 *   • visible labels are nudged apart vertically so they don't overlap on a
 *     narrow (~360 px) screen.
 * Raycasting (pickMeshAt) is only ever called on a tap, never per frame.
 *
 * Author: Muhammad Hashir Javed
 */
import { Vector3 } from 'three'
import { HEART_LABELS } from '../data/heart-labels'
import { pickMeshAt } from '../../shared/raycast.js'

export { pickMeshAt } // re-exported for HeartEngine (shared with the skeleton viewer)

const MIN_GAP = 26 // px between stacked labels at narrow widths

export function makeLabelData(meshesByName) {
  const out = []
  for (const l of HEART_LABELS) {
    const mesh = meshesByName.get(l.mesh)
    if (!mesh) continue // mesh not in this GLB — skip rather than invent
    out.push({ mesh, name: l.name, text: l.text, inside: l.inside, anchor: new Vector3(...l.anchor) })
  }
  return out
}

const _w = new Vector3()
const _cam = new Vector3()
const _n = new Vector3()

/**
 * @returns {{name,text,x,y,visible}[]}  x/y in CSS px relative to the canvas.
 */
export function projectLabels(labelData, camera, domElement, heartCenter, state) {
  const w = domElement.clientWidth
  const h = domElement.clientHeight
  camera.getWorldPosition(_cam)
  const showInside = state.exploded > 0.3 || state.cut || state.seeThrough

  const items = []
  for (const l of labelData) {
    if (l.inside && !showInside) continue

    l.mesh.updateWorldMatrix(true, false)
    _w.copy(l.anchor).applyMatrix4(l.mesh.matrixWorld)

    // Face-away test: outward direction ≈ anchor − heart centre; if the anchor
    // points away from the viewer, hide the label.
    _n.copy(_w).sub(heartCenter)
    if (_n.lengthSq() > 1e-6) {
      _n.normalize()
      const toCam = _cam.clone().sub(_w).normalize()
      if (_n.dot(toCam) < -0.1) continue
    }

    const ndc = _w.clone().project(camera)
    if (ndc.z > 1) continue // behind the camera / far plane
    items.push({
      name: l.name,
      text: l.text,
      x: (ndc.x * 0.5 + 0.5) * w,
      y: (-ndc.y * 0.5 + 0.5) * h,
    })
  }

  // Overlap avoidance: stack by y, push apart to keep MIN_GAP between labels.
  items.sort((a, b) => a.y - b.y)
  for (let i = 1; i < items.length; i++) {
    if (items[i].y - items[i - 1].y < MIN_GAP) items[i].y = items[i - 1].y + MIN_GAP
  }
  return items
}
