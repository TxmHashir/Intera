/**
 * Brings a product's row in line with its reconstruction job. Called from both
 * the status endpoint the dashboard polls AND the webhook handler, so the
 * "download, store, publish" sequence exists exactly once. Ported from Room
 * Lens lib/reconstruction/complete.ts.
 *
 * Author: Muhammad Hashir Javed
 */
import { downloadModel, getProvider } from './index.js';
import { prepareModelForDelivery } from './postprocess.js';
import { saveObject, MODELS_BUCKET } from '../storage.js';
import { Product } from '../../models/Product.js';

// Per-instance dedup: the dashboard polls while a webhook may fire, so the same
// finished job can be picked up twice. Re-running is not corrupting (same path
// overwritten) but wastes a large download. The DB status check is the real backstop.
const inFlight = new Set();

const JOB_TIMEOUT_MS = 2 * 60 * 60 * 1000;
const DISPATCH_TIMEOUT_MS = 10 * 60 * 1000;

export async function reconcileProduct(productId) {
  const key = String(productId);
  if (inFlight.has(key)) return { status: 'processing' };

  const product = await Product.findById(productId).exec();
  if (!product) return { status: 'unchanged' };
  if (product.status !== 'processing') return { status: 'unchanged' };

  // A product with a start time but no job id is mid-dispatch (photos on their
  // way to the provider). If the hosting process died, time it out so the owner
  // can retry rather than stranding it forever.
  if (!product.reconstructionJobId) {
    const dispatchedAt = product.processingStartedAt ? new Date(product.processingStartedAt).getTime() : null;
    if (dispatchedAt && Date.now() - dispatchedAt > DISPATCH_TIMEOUT_MS) {
      await markFailed(productId, 'The scan could not be sent for processing. Try again.');
      return { status: 'failed', message: 'The scan could not be sent for processing.' };
    }
    return { status: 'unchanged' };
  }

  inFlight.add(key);
  try {
    const provider = getProvider(product.reconstructionProvider);
    const jobStatus = await provider.getStatus(product.reconstructionJobId);

    if (jobStatus.state === 'processing') {
      const startedAt = product.processingStartedAt ? new Date(product.processingStartedAt).getTime() : null;
      if (startedAt && Date.now() - startedAt > JOB_TIMEOUT_MS) {
        await markFailed(productId, 'The scan timed out. Try again with a fresh set of photos.');
        return { status: 'failed', message: 'The scan timed out.' };
      }
      return { status: 'processing' };
    }

    if (jobStatus.state === 'failed') {
      await markFailed(productId, jobStatus.message);
      return { status: 'failed', message: jobStatus.message };
    }

    // Succeeded. Pull the result (provider links usually expire within the hour)
    // and re-host it ourselves so the access-code gate is the only way in.
    const base = `${product.shop}/${product._id}`;

    const glb = await downloadModel(jobStatus.glbUrl, { isArchive: jobStatus.isArchive });
    const sized = await prepareModelForDelivery(glb, product.dimensions);
    await saveObject(MODELS_BUCKET, `${base}/model.glb`, Buffer.from(sized));

    let iosPath = null;
    if (jobStatus.usdzUrl) {
      const usdz = await downloadModel(jobStatus.usdzUrl, { isArchive: false });
      await saveObject(MODELS_BUCKET, `${base}/model.usdz`, Buffer.from(usdz));
      iosPath = `${base}/model.usdz`;
    }

    product.modelPath = `${base}/model.glb`;
    product.iosModelPath = iosPath;
    product.status = 'ready';
    product.reconstructionError = null;
    await product.save();

    return { status: 'ready' };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The reconstruction failed.';
    await markFailed(productId, message);
    return { status: 'failed', message };
  } finally {
    inFlight.delete(key);
  }
}

async function markFailed(productId, message) {
  // Truncated (some provider errors carry a stack trace). processingStartedAt
  // cleared so a dead run leaves no timestamp for the stale-dispatch sweep.
  await Product.updateOne(
    { _id: productId },
    { $set: { status: 'failed', reconstructionError: String(message).slice(0, 500), processingStartedAt: null } },
  ).exec();
}

/** Finds the product a provider job belongs to (used by the webhook handler). */
export async function findProductByJobId(provider, jobId) {
  return Product.findOne({ reconstructionProvider: provider, reconstructionJobId: jobId }).exec();
}
