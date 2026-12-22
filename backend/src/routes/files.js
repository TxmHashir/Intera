/**
 * /files — serves stored objects.
 *
 *   /files/public/:bucket/*   public buckets (thumbnails, wearables) served directly.
 *   /files/signed/:bucket/*   private buckets (models, source-photos) served only
 *                             with a valid, unexpired HMAC token — the MERN
 *                             equivalent of a Supabase signed URL.
 *
 * Author: Muhammad Hashir Javed
 */
import { Router } from 'express';
import path from 'node:path';
import { asyncHandler, HttpError } from '../lib/http.js';
import {
  readObject,
  verifySignedToken,
  PUBLIC_BUCKETS,
  PRIVATE_BUCKETS,
} from '../lib/storage.js';

const router = Router();

const CONTENT_TYPES = {
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.usdz': 'model/vnd.usdz+zip',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function contentTypeFor(objectPath) {
  return CONTENT_TYPES[path.extname(objectPath).toLowerCase()] || 'application/octet-stream';
}

// Express 5 removed the bare "*" param name; use a named wildcard and join it.
function objectPathFrom(req) {
  const wildcard = req.params[0] ?? req.params.objectPath ?? '';
  return decodeURIComponent(Array.isArray(wildcard) ? wildcard.join('/') : wildcard);
}

router.get(
  '/public/:bucket/*objectPath',
  asyncHandler(async (req, res) => {
    const { bucket } = req.params;
    if (!PUBLIC_BUCKETS.has(bucket)) throw new HttpError(404, 'Not found');
    const objectPath = objectPathFrom(req);
    const buf = await readObject(bucket, objectPath);
    if (!buf) throw new HttpError(404, 'Not found');
    res.set('Content-Type', contentTypeFor(objectPath));
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  }),
);

router.get(
  '/signed/:bucket/*objectPath',
  asyncHandler(async (req, res) => {
    const { bucket } = req.params;
    if (!PRIVATE_BUCKETS.has(bucket)) throw new HttpError(404, 'Not found');
    const objectPath = objectPathFrom(req);
    const { exp, token } = req.query;
    if (!verifySignedToken(bucket, objectPath, exp, token)) {
      throw new HttpError(403, 'Link expired or invalid');
    }
    const buf = await readObject(bucket, objectPath);
    if (!buf) throw new HttpError(404, 'Not found');
    res.set('Content-Type', contentTypeFor(objectPath));
    // Signed assets are per-request and expiring; never cache them in shared caches.
    res.set('Cache-Control', 'private, no-store');
    res.send(buf);
  }),
);

export default router;
