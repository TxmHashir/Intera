/**
 * raycast.js — shared tap picking for the Education AR viewers. Raycasts on a
 * tap (never per frame) and walks up to the nearest ancestor that is a named,
 * top-level part of the model, returning its mesh name or null.
 *
 * Author: Muhammad Hashir Javed
 */
export function pickMeshAt(clientX, clientY, raycaster, camera, domElement, model, meshesByName) {
  const rect = domElement.getBoundingClientRect()
  const nx = ((clientX - rect.left) / rect.width) * 2 - 1
  const ny = -((clientY - rect.top) / rect.height) * 2 + 1
  raycaster.setFromCamera({ x: nx, y: ny }, camera)
  const hits = raycaster.intersectObject(model, true)
  if (!hits.length) return null
  let o = hits[0].object
  while (o) {
    if (o.name && meshesByName.has(o.name)) return o.name
    o = o.parent
  }
  return null
}
