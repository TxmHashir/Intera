/**
 * Shop — one per owner (migration 002 makes owner unique).
 * Author: Muhammad Hashir Javed
 */
import mongoose from 'mongoose';
import { baseSchemaOptions } from './_shared.js';

const shopSchema = new mongoose.Schema(
  {
    // One shop per owner: the unique index is the equivalent of migration 002's
    // shops_owner_id_key, so a double-submitted onboarding form cannot create two.
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    contact: { type: String, default: null },
    // Denormalised mirror of the subscription. Entitlements are always derived
    // from the Subscription document, never from this field (it can lag).
    subscriptionStatus: { type: String, default: 'trial' },
    createdAt: { type: Date, default: Date.now },
  },
  baseSchemaOptions,
);

export const Shop = mongoose.model('Shop', shopSchema);
