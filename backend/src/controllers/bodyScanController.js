/**
 * Optional 3D body reconstruction for the try-on body scan (ported from Room
 * Lens app/api/body-scan).
 *
 * Forwards one front-facing photo to the HMR 2.0 body-scan service
 * (services/body-scan) and returns its measurements. The service runs on a GPU
 * server, so it is only enabled when BODY_SCAN_URL is set; without it the
 * try-on falls back to its in-browser silhouette estimate.
 *
 * The browser never sees the service URL or the secret — this proxy holds both,
 * checks the caller is signed in, rate-limits them, validates the photo, and
 * passes through only the known numeric measurement fields.
 *
 * LICENCE: the service depends on the SMPL body model, licensed for
 * non-commercial research only. Do not set BODY_SCAN_URL in production for
 * paying shops without a commercial SMPL licence (Meshcapade).
 *
 * Author: Muhammad Hashir Javed
 */
import { asyncHandler, HttpError } from '../lib/http.js';
import { rateLimit } from '../lib/rateLimit.js';
import { bodyScanEnv } from '../config/env.js';

const MAX_BYTES = 8 * 1024 * 1024;
const FIELDS = ['heightCm', 'shoulderCm', 'chestCm', 'waistCm', 'hipCm', 'inseamCm'];

/** GET /api/body-scan — whether 3D reconstruction is available, so the try-on
 *  page knows whether to offer the server scan or only the silhouette estimate. */
export const bodyScanCapability = asyncHandler(async (_req, res) => {
  res.json({ enabled: bodyScanEnv().enabled });
});

/** POST /api/body-scan — one photo + height → measurements, via the GPU service. */
export const bodyScan = asyncHandler(async (req, res) => {
  const cfg = bodyScanEnv();
  if (!cfg.enabled) throw new HttpError(503, 'Body reconstruction is not configured.');

  // Signed-in users only: each call costs GPU time. (requireAuth also runs, so
  // req.user is set; this id scopes the limiter.)
  const limit = rateLimit(`body-scan:${req.user._id}`, { limit: 10, windowMs: 60_000 });
  if (!limit.allowed) {
    res.set('Retry-After', String(limit.retryAfterSeconds));
    throw new HttpError(429, 'Too many scans. Try again in a moment.');
  }

  const image = req.file;
  const heightCm = Number(req.body.heightCm);
  if (
    !image ||
    image.size === 0 ||
    image.size > MAX_BYTES ||
    !/^image\/(jpeg|png)$/.test(image.mimetype)
  ) {
    throw new HttpError(400, 'Send one JPEG or PNG photo under 8 MB.');
  }
  if (!(heightCm >= 120 && heightCm <= 230)) {
    throw new HttpError(400, 'Height must be between 120 and 230 cm.');
  }

  const upstream = new FormData();
  upstream.set('image', new Blob([image.buffer], { type: image.mimetype }), 'front.jpg');
  upstream.set('height_cm', String(heightCm));
  // Optional person box "x0,y0,x1,y1" (photo pixels) — only forwarded if it is
  // exactly four plain numbers.
  const bbox = String(req.body.bbox ?? '');
  if (/^\d{1,5}(,\d{1,5}){3}$/.test(bbox)) upstream.set('bbox', bbox);

  let upstreamRes;
  try {
    upstreamRes = await fetch(`${cfg.url.replace(/\/$/, '')}/scan`, {
      method: 'POST',
      body: upstream,
      headers: { 'x-body-scan-secret': cfg.secret ?? '' },
      // A cold GPU worker — or a CPU-only test box, which takes 10–30 s per
      // scan — needs time; a stuck one must not hang the request forever.
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    throw new HttpError(502, 'The body-scan service did not respond.');
  }
  if (!upstreamRes.ok) throw new HttpError(502, 'The body-scan service failed.');

  // Pass through only the known numeric fields — never forward arbitrary data.
  const data = await upstreamRes.json().catch(() => ({}));
  const out = {};
  for (const k of FIELDS) {
    const v = Number(data[k]);
    if (Number.isFinite(v) && v > 0 && v < 400) out[k] = v;
  }
  res.json(out);
});
