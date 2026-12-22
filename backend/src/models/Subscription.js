/**
 * Subscription — the source of truth for entitlements (migrations 001 + 004).
 * One per shop. Provider-agnostic: `provider` records which gateway owns the
 * row, and the id columns hold whatever that gateway calls its handles.
 * Author: Muhammad Hashir Javed
 */
import mongoose from 'mongoose';
import { baseSchemaOptions } from './_shared.js';

export const SUBSCRIPTION_STATUSES = ['trialing', 'active', 'past_due', 'canceled', 'incomplete'];

const subscriptionSchema = new mongoose.Schema(
  {
    shop: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Shop',
      required: true,
      unique: true,
      index: true,
    },
    plan: { type: String, required: true },
    status: { type: String, enum: SUBSCRIPTION_STATUSES, default: 'trialing' },
    renewsAt: { type: Date, default: null },

    provider: { type: String, default: null },
    providerCustomerId: { type: String, default: null },
    providerSubscriptionId: { type: String, default: null },
    currentPeriodEnd: { type: Date, default: null },
    cancelAtPeriodEnd: { type: Boolean, default: false },

    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  baseSchemaOptions,
);

// Look up a subscription from an inbound webhook payload.
subscriptionSchema.index(
  { provider: 1, providerSubscriptionId: 1 },
  { unique: true, partialFilterExpression: { providerSubscriptionId: { $type: 'string' } } },
);

subscriptionSchema.pre('save', function touchUpdatedAt(next) {
  this.updatedAt = new Date();
  next();
});

export const Subscription = mongoose.model('Subscription', subscriptionSchema);
