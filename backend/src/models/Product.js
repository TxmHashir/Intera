/**
 * Product — a furniture item with a (reconstructed) 3D model.
 *
 * `modelPath` / `iosModelPath` are INTERNAL storage paths, not URLs — the AR
 * page mints a short-lived signed URL per request after a session check, and
 * the raw path never reaches a browser. (Room Lens keeps the misleading column
 * names model_url/ios_model_url; here they are named *Path to prevent that trap.)
 *
 * Author: Muhammad Hashir Javed
 */
import mongoose from 'mongoose';
import { baseSchemaOptions } from './_shared.js';

export const PRODUCT_STATUSES = ['processing', 'ready', 'failed'];

const productSchema = new mongoose.Schema(
  {
    shop: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Shop',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    sku: { type: String, default: null },

    modelPath: { type: String, default: null },
    iosModelPath: { type: String, default: null },
    thumbnailUrl: { type: String, default: null },

    status: { type: String, enum: PRODUCT_STATUSES, default: 'processing', index: true },
    dimensions: { type: String, default: null },

    // Reconstruction pipeline (migration 003).
    reconstructionProvider: { type: String, default: null },
    reconstructionJobId: { type: String, default: null },
    reconstructionError: { type: String, default: null },
    processingStartedAt: { type: Date, default: null },

    createdAt: { type: Date, default: Date.now },
  },
  baseSchemaOptions,
);

// Composite index matching the dashboard's "list by shop + status" access pattern.
productSchema.index({ shop: 1, status: 1 });
// The reconstruction webhook looks a product up by (provider, jobId); sparse so
// products without a job do not collide on null. Mirrors migration 003's partial unique index.
productSchema.index(
  { reconstructionProvider: 1, reconstructionJobId: 1 },
  { unique: true, partialFilterExpression: { reconstructionJobId: { $type: 'string' } } },
);

export const Product = mongoose.model('Product', productSchema);
