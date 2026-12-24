/**
 * One-off migration: copy every object from the local-disk uploads directory
 * into MongoDB GridFS, so the files become shared + persistent (reachable from
 * any instance, e.g. a Render deploy, and surviving redeploys).
 *
 * Run once from backend/:   node src/scripts/migrate-to-gridfs.js
 * It reads MONGODB_URI etc. from backend/.env and writes directly to GridFS,
 * regardless of the current STORAGE_DRIVER setting.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { gridfsSave } from '../lib/gridfsStore.js';

const ROOT = path.isAbsolute(env.storageDir)
  ? env.storageDir
  : path.resolve(process.cwd(), env.storageDir);

const BUCKETS = ['models', 'source-photos', 'thumbnails', 'wearables'];

async function walk(dir) {
  const out = [];
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(full)));
    else if (e.isFile()) out.push(full);
  }
  return out;
}

async function run() {
  console.log(`[migrate] local root: ${ROOT}`);
  await connectDB();

  let total = 0;
  let copied = 0;
  for (const bucket of BUCKETS) {
    const bucketDir = path.join(ROOT, bucket);
    const files = await walk(bucketDir);
    for (const abs of files) {
      total++;
      const objectPath = path.relative(bucketDir, abs).split(path.sep).join('/');
      const buffer = await fs.readFile(abs);
      await gridfsSave(bucket, objectPath, buffer);
      copied++;
      console.log(`[migrate] ${bucket}/${objectPath}  (${buffer.length} bytes)`);
    }
  }

  console.log(`[migrate] done: ${copied}/${total} objects copied into GridFS.`);
  await disconnectDB();
  process.exit(0);
}

run().catch((err) => {
  console.error('[migrate] failed:', err);
  process.exit(1);
});
