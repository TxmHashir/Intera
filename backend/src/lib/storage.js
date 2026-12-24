/**
 * Storage layer. Ports Room Lens's Supabase Storage model to a pluggable
 * driver (local disk now; GridFS can slot in behind the same interface).
 *
 * Buckets → folders. Path convention across every bucket, load-bearing exactly
 * as in Room Lens:  {shopId}/{productId|wearableId}/<filename>
 *
 *   models        private  — served only via a short-lived signed URL, minted
 *                            after validateSession passes.
 *   source-photos private  — handed to a reconstruction provider via a
 *                            longer-lived signed URL; never published.
 *   thumbnails    public   — low-value previews, served straight from a public URL.
 *   wearables     public   — try-on assets loaded into WebGL client-side.
 *
 * Supabase's `createSignedUrl` becomes an HMAC-signed, expiring link to the
 * /files/signed endpoint: the authorisation decision still belongs entirely to
 * the caller (validateSession), and a URL scraped from the page is worthless
 * once it expires.
 *
 * Author: Muhammad Hashir Javed
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { gridfsSave, gridfsRead, gridfsDelete, gridfsDeletePrefix } from './gridfsStore.js';

/** When STORAGE_DRIVER=gridfs, objects live in MongoDB (shared + persistent)
 *  instead of local disk. URL signing below is identical for both drivers. */
const useGridfs = () => env.storageDriver === 'gridfs';

export const MODELS_BUCKET = 'models';
export const PHOTOS_BUCKET = 'source-photos';
export const THUMBNAILS_BUCKET = 'thumbnails';
export const WEARABLES_BUCKET = 'wearables';

export const PUBLIC_BUCKETS = new Set([THUMBNAILS_BUCKET, WEARABLES_BUCKET]);
export const PRIVATE_BUCKETS = new Set([MODELS_BUCKET, PHOTOS_BUCKET]);
const ALL_BUCKETS = new Set([...PUBLIC_BUCKETS, ...PRIVATE_BUCKETS]);

/** Short TTL for model links: long enough for a phone on a slow connection to
 *  pull a few dozen MB, short enough that a scraped URL is dead before sharing. */
export const SIGNED_URL_TTL_SECONDS = 300;
/** Photoset links live far longer — a job can sit in a provider queue before it
 *  fetches the images, and a link that expires mid-queue fails the job for nothing. */
export const PHOTO_SIGNED_TTL_SECONDS = 6 * 60 * 60;

const ROOT = path.isAbsolute(env.storageDir)
  ? env.storageDir
  : path.resolve(process.cwd(), env.storageDir);

function assertBucket(bucket) {
  if (!ALL_BUCKETS.has(bucket)) throw new Error(`Unknown storage bucket: ${bucket}`);
}

/** Resolve a bucket+path to an absolute file path, refusing traversal outside the bucket. */
function resolvePath(bucket, objectPath) {
  assertBucket(bucket);
  const clean = String(objectPath).replace(/^\/+/, '');
  const abs = path.resolve(ROOT, bucket, clean);
  const bucketRoot = path.resolve(ROOT, bucket);
  if (abs !== bucketRoot && !abs.startsWith(bucketRoot + path.sep)) {
    throw new Error('Path escapes its bucket');
  }
  return abs;
}

/** Stores an object, creating parent folders and replacing any previous version. */
export async function saveObject(bucket, objectPath, buffer) {
  assertBucket(bucket);
  if (useGridfs()) return gridfsSave(bucket, objectPath, buffer);
  const abs = resolvePath(bucket, objectPath);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, buffer);
}

/** Reads an object back, or null if it does not exist. */
export async function readObject(bucket, objectPath) {
  assertBucket(bucket);
  if (useGridfs()) return gridfsRead(bucket, objectPath);
  try {
    return await fs.readFile(resolvePath(bucket, objectPath));
  } catch {
    return null;
  }
}

export async function deleteObject(bucket, objectPath) {
  assertBucket(bucket);
  if (useGridfs()) return gridfsDelete(bucket, objectPath);
  try {
    await fs.unlink(resolvePath(bucket, objectPath));
  } catch {
    // Already gone is fine.
  }
}

/** Removes a whole prefix (e.g. everything under one product), best-effort. */
export async function deletePrefix(bucket, prefix) {
  assertBucket(bucket);
  if (useGridfs()) return gridfsDeletePrefix(bucket, prefix);
  try {
    await fs.rm(resolvePath(bucket, prefix), { recursive: true, force: true });
  } catch {
    // ignore
  }
}

/** Public URL for a thumbnail/wearable object — no round trip, no signature. */
export function publicUrl(bucket, objectPath) {
  if (!objectPath) return null;
  if (!PUBLIC_BUCKETS.has(bucket)) throw new Error(`${bucket} is not a public bucket`);
  return `${env.publicUrl}/files/public/${bucket}/${encodePath(objectPath)}`;
}

export const publicThumbnailUrl = (p) => publicUrl(THUMBNAILS_BUCKET, p);
export const publicWearableUrl = (p) => publicUrl(WEARABLES_BUCKET, p);

function encodePath(objectPath) {
  return String(objectPath)
    .replace(/^\/+/, '')
    .split('/')
    .map(encodeURIComponent)
    .join('/');
}

/** HMAC over bucket:path:exp. Ties a token to one object and one expiry. */
function signToken(bucket, objectPath, exp) {
  return crypto
    .createHmac('sha256', env.modelUrlSecret)
    .update(`${bucket}:${String(objectPath).replace(/^\/+/, '')}:${exp}`)
    .digest('hex');
}

export function verifySignedToken(bucket, objectPath, exp, token) {
  const expNum = Number(exp);
  if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) return false;
  const expected = signToken(bucket, objectPath, expNum);
  if (!token || token.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}

/**
 * Mints a short-lived signed URL for a private object. Only ever call this
 * after an access check has passed — it signs whatever it is handed; the
 * authorisation decision belongs to the caller (validateSession).
 */
export function createSignedUrl(bucket, objectPath, ttlSeconds = SIGNED_URL_TTL_SECONDS) {
  if (!objectPath) return null;
  if (!PRIVATE_BUCKETS.has(bucket)) throw new Error(`${bucket} is not a private bucket`);
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const token = signToken(bucket, objectPath, exp);
  return `${env.publicUrl}/files/signed/${bucket}/${encodePath(objectPath)}?exp=${exp}&token=${token}`;
}

export const createSignedModelUrl = (p, ttl = SIGNED_URL_TTL_SECONDS) =>
  p ? createSignedUrl(MODELS_BUCKET, p, ttl) : null;

/** Signs source photographs for a reconstruction provider to fetch. */
export function createSignedPhotoUrls(paths, ttlSeconds = PHOTO_SIGNED_TTL_SECONDS) {
  return paths
    .filter(Boolean)
    .map((p) => ({ path: p, url: createSignedUrl(PHOTOS_BUCKET, p, ttlSeconds) }));
}

/** Signs both model formats in parallel. A missing .usdz is normal — it only
 *  affects whether iOS Quick Look gets a native asset. */
export function signModelUrls(product) {
  return {
    modelUrl: createSignedModelUrl(product.modelPath),
    iosModelUrl: createSignedModelUrl(product.iosModelPath),
  };
}
