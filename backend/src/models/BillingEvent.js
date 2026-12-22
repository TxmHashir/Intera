/**
 * BillingEvent — webhook idempotency ledger (migration 004).
 *
 * Every gateway retries webhooks and most guarantee at-least-once delivery.
 * Insert the event id here first; a duplicate-key error means it is a replay,
 * so skip it. Without this, a retried "payment succeeded" extends a billing
 * period twice.
 *
 * Author: Muhammad Hashir Javed
 */
import mongoose from 'mongoose';
import { baseSchemaOptions } from './_shared.js';

const billingEventSchema = new mongoose.Schema(
  {
    provider: { type: String, required: true },
    eventId: { type: String, required: true },
    eventType: { type: String, default: null },
    payload: { type: mongoose.Schema.Types.Mixed, default: null },
    receivedAt: { type: Date, default: Date.now },
  },
  baseSchemaOptions,
);

billingEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });

export const BillingEvent = mongoose.model('BillingEvent', billingEventSchema);
