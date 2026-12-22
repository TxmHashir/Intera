/**
 * Billing: plan catalogue, checkout, entitlements, and the gateway webhook.
 * Ported from Room Lens app/api/checkout + app/api/webhooks/billing, adapted to
 * Express + Mongoose.
 *
 * Author: Muhammad Hashir Javed
 */
import { asyncHandler, HttpError } from '../lib/http.js';
import { getBillingProvider } from '../lib/billing/index.js';
import { PLANS, PURCHASABLE_PLANS, isPlanId, formatPrice } from '../lib/billing/plans.js';
import { BillingError } from '../lib/billing/types.js';
import { getEntitlements } from '../lib/billing/entitlements.js';
import { env } from '../config/env.js';
import { Subscription } from '../models/Subscription.js';
import { BillingEvent } from '../models/BillingEvent.js';
import { Shop } from '../models/Shop.js';

/** Adds a human-readable price string without duplicating the formatter client-side. */
function withPrice(plan) {
  return { ...plan, priceLabel: formatPrice(plan) };
}

/** GET /api/billing/plans — public catalogue for the pricing page. */
export const listPlans = asyncHandler(async (_req, res) => {
  res.json({
    plans: Object.values(PLANS).map(withPrice),
    purchasable: PURCHASABLE_PLANS.map((p) => p.id),
  });
});

/** GET /api/billing — the signed-in shop's entitlements + current plan. */
export const getBilling = asyncHandler(async (req, res) => {
  const entitlements = await getEntitlements(req.shop._id);
  res.json({
    entitlements: { ...entitlements, plan: withPrice(entitlements.plan) },
    provider: getBillingProvider().name,
  });
});

/**
 * POST /api/billing/checkout — start a checkout for the signed-in shop.
 *
 * The plan is resolved from the server-side catalogue by id; the request body
 * carries only that id. Accepting a price or currency from the client would let
 * a customer name their own figure.
 */
export const startCheckout = asyncHandler(async (req, res) => {
  const planId = req.body?.planId ? String(req.body.planId) : '';
  if (!isPlanId(planId)) throw new HttpError(400, 'Unknown plan.');

  const plan = PLANS[planId];
  if (plan.priceMinor === 0) throw new HttpError(400, 'That plan is not purchasable.');

  try {
    const provider = getBillingProvider();
    const session = await provider.startCheckout({
      shopId: String(req.shop._id),
      plan,
      successUrl: `${env.clientUrl}/dashboard/billing`,
      cancelUrl: `${env.clientUrl}/pricing`,
      customerEmail: req.user?.email ?? null,
    });

    res.json({ redirectUrl: session.redirectUrl, reference: session.providerReference });
  } catch (error) {
    if (error instanceof BillingError) throw new HttpError(502, error.message);
    throw error;
  }
});

/**
 * POST /api/webhooks/billing — gateway callback.
 *
 * Three things make this safe to expose, all load-bearing:
 *  1. The adapter verifies the payload's signature before anything is read from
 *     it. A null return means reject, full stop.
 *  2. Every accepted event is recorded in BillingEvent under a unique
 *     (provider, eventId). Gateways deliver at least once, so without this a
 *     retried "payment succeeded" would extend a billing period twice.
 *  3. Entitlement decisions read the Subscription document; Shop.subscriptionStatus
 *     is only a denormalised mirror for quick display.
 */
export const webhook = asyncHandler(async (req, res) => {
  const provider = getBillingProvider();
  const event = await provider.parseWebhook(req);

  if (!event) return res.status(400).json({ error: 'Rejected.' });
  if (event.type === 'ignored') return res.json({ ok: true, ignored: true });

  // Claim the event id first. A duplicate-key error means this delivery is a
  // replay of one already applied, so acknowledge and stop.
  try {
    await BillingEvent.create({
      provider: provider.name,
      eventId: event.eventId,
      eventType: event.type,
      payload: safeBody(req),
    });
  } catch (error) {
    if (error?.code === 11000) return res.json({ ok: true, duplicate: true });
    throw error;
  }

  if (!event.shopId) return res.json({ ok: true, unmatched: true });

  const plan = event.planId && isPlanId(event.planId) ? event.planId : 'trial';

  await Subscription.findOneAndUpdate(
    { shop: event.shopId },
    {
      $set: {
        plan,
        status: event.status,
        provider: provider.name,
        providerCustomerId: event.providerCustomerId,
        providerSubscriptionId: event.providerSubscriptionId,
        currentPeriodEnd: event.currentPeriodEnd,
        renewsAt: event.currentPeriodEnd,
        updatedAt: new Date(),
      },
      $setOnInsert: { shop: event.shopId },
    },
    { upsert: true, setDefaultsOnInsert: true },
  ).exec();

  // Denormalised mirror used for quick display only.
  await Shop.updateOne({ _id: event.shopId }, { $set: { subscriptionStatus: event.status } }).exec();

  res.json({ ok: true });
});

function safeBody(req) {
  return req.body && typeof req.body === 'object' ? req.body : null;
}
