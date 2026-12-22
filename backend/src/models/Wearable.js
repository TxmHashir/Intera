/**
 * Wearable — a virtual try-on asset (migration 007).
 *
 * A separate asset class from Product: a small .glb rigged to sit on a face, or
 * a transparent cut-out PNG — not a room-scale reconstructed model, so it skips
 * the photogrammetry pipeline entirely. Per-asset calibration (scale + x/y
 * offset) lives on the row because the right numbers depend on the asset's own
 * proportions and pivot, dialled in once on the try-on page.
 *
 * `assetPath` is a storage path in the PUBLIC wearables area (null while a draft
 * waits for its upload), served straight to WebGL client-side — no signing.
 *
 * Author: Tayab
 */
import mongoose from 'mongoose';
import { baseSchemaOptions } from './_shared.js';

export const WEARABLE_TYPES = ['glasses', 'earrings', 'necklace', 'shoes', 'top', 'bottom'];

const wearableSchema = new mongoose.Schema(
  {
    shop: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Shop',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: WEARABLE_TYPES, required: true },
    assetPath: { type: String, default: null },
    scale: { type: Number, default: 1 },
    offsetX: { type: Number, default: 0 },
    offsetY: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now },
  },
  baseSchemaOptions,
);

export const Wearable = mongoose.model('Wearable', wearableSchema);
