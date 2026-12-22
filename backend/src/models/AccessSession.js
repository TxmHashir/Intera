/**
 * AccessSession — the Session Passes mechanism. One collection for every policy
 * type (migration 001). `boundTo` is polymorphic (a product/shop/table id
 * depending on policyType) so it carries no ref.
 *
 * Validity is decided ONLY in lib/sessions.js — never trust a field here as an
 * access grant without running it through validateSession.
 *
 * Author: Muhammad Hashir Javed
 */
import mongoose from 'mongoose';
import { baseSchemaOptions } from './_shared.js';

export const POLICY_TYPES = ['timer', 'table_state', 'agent_issued', 'consult_issued', 'date_bound'];
export const RENEWABLE_BY = ['customer', 'shop', 'agent', 'none'];
export const SESSION_STATES = ['active', 'cleared'];

const accessSessionSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, index: true },
    // Polymorphic id (product/shop/table). Stored as ObjectId; always compared
    // by string so a dangling reference is a missing_target, not a crash.
    boundTo: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    policyType: { type: String, enum: POLICY_TYPES, required: true },
    expiresAt: { type: Date, default: null },
    state: { type: String, enum: SESSION_STATES, default: 'active' },
    renewableBy: { type: String, enum: RENEWABLE_BY, default: 'customer' },
    issuedAt: { type: Date, default: Date.now },
  },
  baseSchemaOptions,
);

accessSessionSchema.index({ boundTo: 1, policyType: 1 });

export const AccessSession = mongoose.model('AccessSession', accessSessionSchema);
