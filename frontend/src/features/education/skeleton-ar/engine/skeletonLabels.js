/**
 * skeletonLabels.js — turns SKELETON_LABELS into per-frame screen positions.
 * Each label's `anchor` is in its mesh's LOCAL space, so projecting
 * mesh.localToWorld(anchor) makes the label follow the bone when it moves.
 *
 * Rules (spec §4):
 *   • By default only `primary` labels show (left-side + single bones), so the
 *     screen isn't crowded.
 *   • Show the 8–10 that fit best at the current zoom; reveal more (and the
 *     non-primary right-side labels) as the student zooms in.
 *   • A label whose anchor faces away from the camera is hidden.
 *   • Visible labels are nudged apart vertically so they never overlap at ~360px.
 *
 * Tap picking uses the shared raycast helper (pickMeshAt), re-exported here.
 *
 * Author: Muhammad Hashir Javed
 */
import { Vector3 } from 'three'
import { SKELETON_LABELS } from '../data/skeleton-labels'
import { pickMeshAt } from '../../shared/raycast.js'

export { pickMeshAt }

const MIN_GAP = 34 // px between stacked labels (two-line label at narrow widths)

export function makeLabelData(meshesByName) {
  const out = []
  for (const l of SKELETON_LABELS) {
    const mesh = meshesByName.get(l.mesh)
    if (!mesh) continue // mesh not in this GLB — skip rather than invent
    out.push({
      meshName: l.mesh,
      mesh,
      name: l.name,
      scientific: l.scientific,
      text: l.text,
      primary: l.primary,
      anchor: new Vector3(...l.anchor),
    })
  }
  return out
}

const _w = new Vector3()
const _cam = new Vector3()
const _n = new Vector3()

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}

/**
 * @returns {{meshName,name,scientific,x,y}[]}  x/y in CSS px relative to the canvas.
 */
export function projectLabels(labelData, camera, domElement, center, state) {
  const w = domElement.clientWidth
  const h = domElement.clientHeight
  const userScale = state.userScale || 1
  camera.getWorldPosition(_cam)

  // More labels (and the right-side pairs) appear as the student zooms in.
  const includeSecondary = userScale > 1.5
  const maxCount = clamp(Math.round(8 + (userScale - 1) * 9), 8, labelData.length)

  const items = []
  for (const l of labelData) {
    if (!l.primary && !includeSecondary) continue

    l.mesh.updateWorldMatrix(true, false)
    _w.copy(l.anchor).applyMatrix4(l.mesh.matrixWorld)

    // Face-away test: outward direction ≈ anchor − model centre.
    _n.copy(_w).sub(center)
    if (_n.lengthSq() > 1e-6) {
      _n.normalize()
      const toCam = _cam.clone().sub(_w).normalize()
      if (_n.dot(toCam) < -0.1) continue
    }

    const ndc = _w.clone().project(camera)
    if (ndc.z > 1) continue // behind the camera / far plane
    const x = (ndc.x * 0.5 + 0.5) * w
    const y = (-ndc.y * 0.5 + 0.5) * h
    items.push({
      meshName: l.meshName,
      name: l.name,
      scientific: l.scientific,
      x,
      y,
      // "fit best" = closest to screen centre, so the most relevant stay visible.
      centrality: Math.hypot(x - w / 2, y - h / 2),
    })
  }

  // Keep only the most central maxCount, then stack them apart vertically.
  items.sort((a, b) => a.centrality - b.centrality)
  const shown = items.slice(0, maxCount)
  shown.sort((a, b) => a.y - b.y)
  for (let i = 1; i < shown.length; i++) {
    if (shown[i].y - shown[i - 1].y < MIN_GAP) shown[i].y = shown[i - 1].y + MIN_GAP
  }
  // Drop any pushed off the bottom edge (keeps them from overlapping the toolbar).
  return shown.filter((it) => it.y < h - 8 && it.y > 4)
}
