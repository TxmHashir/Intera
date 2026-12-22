/**
 * Shim for the ported calibration panel, which was written against a Next.js
 * server action `saveWearableCalibration(dbId, calibration)`. Here it PATCHes
 * the wearable row through the REST API and returns the same `{ error }` shape
 * the panel expects.
 * Author: Muhammad Hashir Javed
 */
import { wearableApi } from '../api/endpoints.js'

export async function saveWearableCalibration(dbId, { scale, offsetX, offsetY }) {
  try {
    const fd = new FormData()
    fd.set('scale', String(scale))
    fd.set('offsetX', String(offsetX))
    fd.set('offsetY', String(offsetY))
    await wearableApi.update(dbId, fd)
    return {}
  } catch (err) {
    return { error: err?.message || 'Could not save calibration.' }
  }
}
