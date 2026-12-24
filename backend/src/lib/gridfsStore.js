/**
 * GridFS storage driver. Keeps uploaded objects (models, photos, thumbnails,
 * wearables) inside MongoDB itself, so they are shared across every instance
 * that talks to the same database and survive an ephemeral host's redeploys
 * (e.g. Render's free tier, whose local disk is wiped on each deploy).
 *
 * It implements the same four primitives the local-disk driver exposes, keyed
 * by "<bucket>/<objectPath>" so the bucket+path convention is preserved.
 *
 * Uses mongoose's bundled MongoDB driver and the app's existing default
 * connection — no extra dependency, no second connection.
 */
import mongoose from 'mongoose';

const BUCKET_NAME = 'uploads';

function gridBucket() {
  const db = mongoose.connection?.db;
  if (!db) throw new Error('GridFS: MongoDB connection is not ready yet');
  return new mongoose.mongo.GridFSBucket(db, { bucketName: BUCKET_NAME });
}

function key(bucket, objectPath) {
  return `${bucket}/${String(objectPath).replace(/^\/+/, '')}`;
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function deleteByName(gb, filename) {
  const files = await gb.find({ filename }).toArray();
  for (const f of files) {
    try {
      await gb.delete(f._id);
    } catch {
      // already gone is fine
    }
  }
}

export async function gridfsSave(bucket, objectPath, buffer) {
  const gb = gridBucket();
  const filename = key(bucket, objectPath);
  // Replace any previous version so reads are unambiguous.
  await deleteByName(gb, filename);
  await new Promise((resolve, reject) => {
    const stream = gb.openUploadStream(filename);
    stream.on('error', reject);
    stream.on('finish', resolve);
    stream.end(buffer);
  });
}

export async function gridfsRead(bucket, objectPath) {
  const gb = gridBucket();
  const filename = key(bucket, objectPath);
  const files = await gb.find({ filename }).sort({ uploadDate: -1 }).limit(1).toArray();
  if (!files.length) return null;
  return await new Promise((resolve, reject) => {
    const chunks = [];
    gb.openDownloadStream(files[0]._id)
      .on('data', (c) => chunks.push(c))
      .on('error', reject)
      .on('end', () => resolve(Buffer.concat(chunks)));
  });
}

export async function gridfsDelete(bucket, objectPath) {
  await deleteByName(gridBucket(), key(bucket, objectPath));
}

export async function gridfsDeletePrefix(bucket, prefix) {
  const gb = gridBucket();
  const pfx = key(bucket, prefix);
  const files = await gb.find({ filename: { $regex: `^${escapeRegex(pfx)}` } }).toArray();
  for (const f of files) {
    try {
      await gb.delete(f._id);
    } catch {
      // ignore
    }
  }
}
