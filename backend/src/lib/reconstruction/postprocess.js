/**
 * Everything applied to a model between "we have the geometry" and "a customer
 * can open it". Shared by the reconstruction path and the hand-upload path so a
 * model gets identical treatment however it arrived.
 *
 * Order is deliberate: simplify first (so later steps work on a fraction of the
 * data), then double-side (open shells + Quick Look's dropped material flag),
 * then scale (a node transform, unaffected by the geometry changes).
 *
 * Author: Muhammad Hashir Javed
 */
import { bakeDoubleSided, makeDoubleSided } from './glb.js';
import { scaleGlbToDimensions } from './scale.js';
import { simplifyGlb } from './simplify.js';

export async function prepareModelForDelivery(glb, dimensions) {
  const reduced = await simplifyGlb(glb);
  const solid = bakeDoubleSided(makeDoubleSided(reduced));
  return scaleGlbToDimensions(solid, dimensions);
}
