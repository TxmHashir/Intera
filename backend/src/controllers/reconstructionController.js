/**
 * Reconstruction pipeline endpoints. Ported from Room Lens's process/status/
 * webhook routes, adapted to Express + Mongoose + local storage.
 *
 *  - uploadPhotos   (owner) store source photos the browser sends
 *  - clearPhotos    (owner) drop the current photoset (for a retry)
 *  - processProduct (owner) hand photos to the provider; 202 + async dispatch
 *  - getStatus      (owner) poll + reconcile (completes even if the webhook never fires)
 *  - webhook        (public, secret-checked) reconcile sooner
 *
 * Author: Muhammad Hashir Javed
 */
import path from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { asyncHandler, HttpError } from '../lib/http.js';
import { Product } from '../models/Product.js';
import { ProductPhoto } from '../models/ProductPhoto.js';
import {
  saveObject,
  deletePrefix,
  createSignedPhotoUrls,
  PHOTOS_BUCKET,
} from '../lib/storage.js';
import { getProvider, isSelectableProvider } from '../lib/reconstruction/index.js';
import { ReconstructionError } from '../lib/reconstruction/types.js';
import { reconcileProduct, findProductByJobId } from '../lib/reconstruction/complete.js';
import { reconstructionEnv } from '../config/env.js';

function ownedProduct(req) {
  return Product.findOne({ _id: req.params.id, shop: req.shop._id }).exec();
}

/** POST /api/products/:id/photos — append uploaded source photos. */
export const uploadPhotos = asyncHandler(async (req, res) => {
  const product = await ownedProduct(req);
  if (!product) throw new HttpError(404, 'Product not found');

  const files = req.files || [];
  if (files.length === 0) throw new HttpError(400, 'No photos uploaded');

  const existing = await ProductPhoto.countDocuments({ product: product._id });
  const base = `${req.shop._id}/${product._id}`;
  const rows = [];
  for (let i = 0; i < files.length; i += 1) {
    const position = existing + i;
    const ext = path.extname(files[i].originalname).toLowerCase() || '.jpg';
    const storagePath = `${base}/photo-${position}${ext}`;
    await saveObject(PHOTOS_BUCKET, storagePath, files[i].buffer);
    rows.push({ product: product._id, storagePath, position });
  }
  await ProductPhoto.insertMany(rows);

  const total = existing + rows.length;
  res.status(201).json({ added: rows.length, total });
});

/** DELETE /api/products/:id/photos — clear the photoset (for a fresh scan). */
export const clearPhotos = asyncHandler(async (req, res) => {
  const product = await ownedProduct(req);
  if (!product) throw new HttpError(404, 'Product not found');
  await ProductPhoto.deleteMany({ product: product._id }).exec();
  await deletePrefix(PHOTOS_BUCKET, `${req.shop._id}/${product._id}`);
  res.json({ ok: true });
});

/** POST /api/products/:id/process — dispatch reconstruction. */
export const processProduct = asyncHandler(async (req, res) => {
  const product = await ownedProduct(req);
  if (!product) throw new HttpError(404, 'Product not found');

  // Per-scan technique, validated against an allow-list (never trust the body
  // to name an arbitrary provider).
  const requested = isSelectableProvider(req.body?.mode) ? req.body.mode : null;

  // 'processing' alone does not mean busy: a product is created in that state
  // before it has photos. Busy = an accepted job (jobId) OR a dispatch in
  // flight (a start time but no jobId yet, which blocks a double-tap).
  if (product.status === 'processing' && (product.reconstructionJobId || product.processingStartedAt)) {
    throw new HttpError(409, 'A scan is already running for this product.');
  }

  const photos = await ProductPhoto.find({ product: product._id }).sort({ position: 1 }).exec();
  const provider = getProvider(requested);

  if (photos.length < provider.minPhotos) {
    throw new HttpError(400, `${provider.name} needs at least ${provider.minPhotos} photos. You have ${photos.length}.`);
  }

  const signed = createSignedPhotoUrls(photos.slice(0, provider.maxPhotos).map((p) => p.storagePath));
  if (signed.length === 0) throw new HttpError(500, 'Could not read the uploaded photos.');

  // Claim the product before responding, so a second request cannot slip past
  // the busy check above.
  product.status = 'processing';
  product.reconstructionProvider = provider.name;
  product.reconstructionJobId = null;
  product.reconstructionError = null;
  product.processingStartedAt = new Date();
  await product.save();

  // Respond immediately; do the (minutes-long) handover asynchronously so a
  // phone that locks its screen cannot abort the upload mid-flight.
  res.status(202).json({ status: 'processing', dispatching: true });

  dispatch(product._id, provider, signed).catch(() => {
    /* dispatch handles its own failure below */
  });
});

/** The async handover, out of the request lifecycle. */
async function dispatch(productId, provider, signed) {
  try {
    const job = await provider.createJob(signed.map(({ path: p, url }) => ({ path: p, url })));
    // Only attach the job id if this dispatch still owns the product (not
    // deleted or restarted while we uploaded).
    await Product.updateOne(
      { _id: productId, status: 'processing', reconstructionJobId: null },
      { $set: { reconstructionJobId: job.providerJobId } },
    ).exec();
  } catch (error) {
    console.error(`[process] dispatch failed for product ${productId}`, error);
    const message =
      error instanceof ReconstructionError
        ? error.message
        : error instanceof Error
          ? `Could not start the scan: ${error.message}`
          : 'Could not start the scan. Try again.';
    await Product.updateOne(
      { _id: productId },
      { $set: { status: 'failed', reconstructionError: message, processingStartedAt: null } },
    ).exec();
  }
}

/** GET /api/products/:id/status — poll + reconcile. */
export const getStatus = asyncHandler(async (req, res) => {
  const product = await ownedProduct(req);
  if (!product) throw new HttpError(404, 'Product not found');

  if (product.status === 'processing') await reconcileProduct(product._id);

  const current = await Product.findById(product._id).select('status reconstructionError').exec();
  res.set('Cache-Control', 'no-store');
  res.json({ status: current?.status ?? product.status, error: current?.reconstructionError ?? null });
});

/** POST /api/webhooks/reconstruction — provider callback (optimisation, not a
 *  dependency; the poll reconciles regardless). The payload is a hint only:
 *  the real state is read back from the provider by reconcileProduct. */
export const webhook = asyncHandler(async (req, res) => {
  const expected = reconstructionEnv().webhookSecret;
  if (expected) {
    // KIRI sends the secret verbatim in x-signature (not an HMAC).
    const provided = req.headers['x-signature'] || '';
    const a = Buffer.from(String(provided));
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new HttpError(401, 'Unauthorized');
    }
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const jobId =
    firstString(body, ['serialize', 'task_id', 'taskId', 'id', 'job_id']) ??
    firstString(body.data && typeof body.data === 'object' ? body.data : {}, ['serialize', 'task_id', 'taskId', 'id']);

  if (!jobId) throw new HttpError(400, 'No job id in payload.');

  const providerName = typeof body.provider === 'string' ? body.provider : null;
  const product =
    (providerName ? await findProductByJobId(providerName, jobId) : null) ||
    (await findProductByJobId('kiri', jobId)) ||
    (await findProductByJobId('kiri-featureless', jobId)) ||
    (await findProductByJobId('meshy', jobId));

  // Always 200 on an unknown job — a non-2xx makes the provider retry a callback
  // that will never match.
  if (!product) return res.json({ ok: true, matched: false });

  const outcome = await reconcileProduct(product._id);
  res.json({ ok: true, matched: true, outcome: outcome.status });
});

function firstString(source, keys) {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return null;
}
