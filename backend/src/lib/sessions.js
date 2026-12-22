/**
 * The single source of truth for whether an access code grants access.
 *
 * Ported from Room Lens's lib/sessions.ts. Every public read path MUST funnel
 * through validateSession. Three rules make it trustworthy, and all are
 * load-bearing:
 *
 *  1. No caller may supply an expiry or validity flag — expiry is read from the
 *     database and compared against the server clock. A client-supplied expiry
 *     is a client-controlled authorisation decision.
 *  2. The policy switch is exhaustive and FAILS CLOSED. An unrecognised
 *     policyType denies access; a time-bounded session with a null expiry is
 *     treated as expired, not as "never expires".
 *  3. A `cleared` session is dead regardless of policy — how a shop revokes
 *     access ahead of expiry.
 *
 * Author: Muhammad Hashir Javed
 */
import { AccessSession } from '../models/AccessSession.js';
import { Product } from '../models/Product.js';
import { Shop } from '../models/Shop.js';
import { ScanEvent } from '../models/ScanEvent.js';
import { generateCode } from './codes.js';

/** How long a freshly issued or renewed timer session stays valid. */
export const SESSION_DURATION_DAYS = 6;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Applies the rule for one policy type. Pure function of the session document,
 * so it is unit-testable without a database.
 * @returns {'ok'|'expired'|'cleared'|'revoked'|'unsupported_policy'}
 */
export function checkPolicy(session) {
  // A cleared session is dead regardless of policy. Checked before any
  // time-based rule because it is how a shop revokes access early.
  if (session.state === 'cleared') {
    return session.policyType === 'table_state' ? 'cleared' : 'revoked';
  }

  switch (session.policyType) {
    // Time-bounded policies. They differ only in who may renew and how
    // expiresAt was first computed — both decided at issue time. By validation
    // time the rule is identical.
    case 'timer':
    case 'consult_issued':
    case 'date_bound':
    case 'agent_issued': {
      if (!session.expiresAt) {
        // A time-bounded session with no expiry is a data bug. Fail closed:
        // treating null as "never expires" turns one bad insert into permanent
        // public access.
        return 'expired';
      }
      return new Date(session.expiresAt).getTime() > Date.now() ? 'ok' : 'expired';
    }

    // Gated on staff toggling the table, not a clock. The cleared check above
    // already handled the negative case.
    case 'table_state':
      return 'ok';

    default:
      // Unrecognised policy → deny. Adding a policy type elsewhere cannot
      // silently open a hole here.
      return 'unsupported_policy';
  }
}

/**
 * @returns {Promise<
 *   | { valid: true, session, product, shop }
 *   | { valid: false, reason: string, session: object|null }
 * >}
 */
export async function validateSession(code) {
  // Reject anything that cannot be a code before touching the database.
  if (!code || code.length > 64) {
    return { valid: false, reason: 'not_found', session: null };
  }

  const session = await AccessSession.findOne({ code }).exec();
  if (!session) {
    return { valid: false, reason: 'not_found', session: null };
  }

  const policyResult = checkPolicy(session);
  if (policyResult !== 'ok') {
    return { valid: false, reason: policyResult, session };
  }

  // Resolve what the session is bound to. boundTo is polymorphic and carries no
  // ref, so a session can point at a deleted product — that is missing_target,
  // not an access grant.
  const product = await Product.findById(session.boundTo).exec();
  if (!product) {
    return { valid: false, reason: 'missing_target', session };
  }

  const shop = await Shop.findById(product.shop).exec();
  if (!shop) {
    return { valid: false, reason: 'missing_target', session };
  }

  return { valid: true, session, product, shop };
}

/** Whether the holder of the code may renew it themselves. */
export function isCustomerRenewable(session) {
  return session.policyType === 'timer' && session.renewableBy === 'customer';
}

/**
 * Extends a timer session, server-side only.
 *
 * The new expiry is measured from whichever is later — now, or the current
 * expiry — so renewing an expired code grants a full fresh window while
 * renewing early does not shorten a session that still had time left.
 * @returns {Promise<{ok:true, session}|{ok:false, reason:string}>}
 */
export async function renewSession(code) {
  const session = await AccessSession.findOne({ code }).exec();
  if (!session) return { ok: false, reason: 'not_found' };

  // Policies renewable by shop/agent are renewed from the dashboard under an
  // authenticated owner check — never from this public path.
  if (!isCustomerRenewable(session)) return { ok: false, reason: 'policy_forbids' };

  const current = session.expiresAt ? new Date(session.expiresAt).getTime() : 0;
  const base = Math.max(Date.now(), current);
  const expiresAt = new Date(base + SESSION_DURATION_DAYS * DAY_MS);

  // Re-assert the policy in the update filter itself, so a shop flipping
  // renewableBy mid-flight loses the race safely (atomic conditional update).
  const updated = await AccessSession.findOneAndUpdate(
    { _id: session._id, policyType: 'timer', renewableBy: 'customer' },
    { $set: { expiresAt } },
    { returnDocument: 'after' },
  ).exec();

  if (!updated) return { ok: false, reason: 'policy_forbids' };

  await recordScan(updated._id, { renewed: true });
  return { ok: true, session: updated };
}

/**
 * Issues a new timer session bound to a product. Retries on the unique code
 * constraint — a collision at 2^49 codes is vanishingly unlikely, but
 * "vanishingly unlikely" and "handled" differ by one failed insert at 3am.
 */
export async function createTimerSession(productId) {
  const expiresAt = new Date(Date.now() + SESSION_DURATION_DAYS * DAY_MS);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await AccessSession.create({
        code: generateCode(),
        boundTo: productId,
        policyType: 'timer',
        expiresAt,
        state: 'active',
        renewableBy: 'customer',
      });
    } catch (err) {
      // 11000 = duplicate key (code collision). Anything else is a real failure.
      if (err?.code !== 11000) throw err;
    }
  }

  throw new Error('Could not generate a unique access code after 5 attempts');
}

/** Appends to the analytics trail. Never throws — a lost metric must not take
 *  down the page the customer is trying to view. */
export async function recordScan(sessionId, { renewed = false } = {}) {
  try {
    await ScanEvent.create({ session: sessionId, renewed });
  } catch {
    // Intentionally swallowed.
  }
}
