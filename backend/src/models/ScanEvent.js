/**
 * ScanEvent — analytics trail, one row per code scan/renewal (migration 001).
 * Author: Muhammad Shayan Hassan
 */
import mongoose from 'mongoose';
import { baseSchemaOptions } from './_shared.js';

const scanEventSchema = new mongoose.Schema(
  {
    session: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccessSession',
      required: true,
      index: true,
    },
    scannedAt: { type: Date, default: Date.now },
    renewed: { type: Boolean, default: false },
  },
  baseSchemaOptions,
);

export const ScanEvent = mongoose.model('ScanEvent', scanEventSchema);
