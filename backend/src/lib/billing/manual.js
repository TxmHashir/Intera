/**
 * Offline payment: bank transfer or over-the-counter deposit, confirmed by a
 * human (ported from Room Lens lib/billing/manual.ts).
 *
 * This is not a placeholder. Invoiced bank transfer is how a large share of B2B
 * software in Pakistan is actually paid for, and it needs no gateway account,
 * no integration review, and no card infrastructure — which makes it a
 * legitimate way to take the first paying customers while a gateway application
 * is still in progress.
 *
 * It also keeps the rest of the billing system honest: the checkout route,
 * webhook route, entitlements, and dashboard all work end to end against this
 * adapter, so adding a real gateway later means writing one file rather than
 * discovering what else was coupled to it.
 *
 * Activation is deliberately manual. The webhook path requires
 * BILLING_MANUAL_SECRET and is meant to be called by you, from your own
 * machine, once payment has actually cleared.
 *
 * Author: Muhammad Hashir Javed
 */
import { randomUUID } from 'node:crypto';

export const manualProvider = {
  name: 'manual',
  recurring: false,

  async startCheckout(request) {
    const reference = randomUUID().slice(0, 8).toUpperCase();

    // No redirect to a gateway — the customer is sent to an internal page
    // showing what to transfer and the reference to quote.
    const url = new URL(request.successUrl);
    url.searchParams.set('method', 'manual');
    url.searchParams.set('plan', request.plan.id);
    url.searchParams.set('reference', reference);

    return { redirectUrl: url.toString(), providerReference: reference };
  },

  async parseWebhook(req) {
    const secret = process.env.BILLING_MANUAL_SECRET;

    // Without a configured secret this endpoint would let anyone grant
    // themselves a paid plan, so absence of the secret rejects rather than
    // waves through.
    if (!secret) return null;
    if (req.get('x-billing-secret') !== secret) return null;

    const body = req.body && typeof req.body === 'object' ? req.body : {};

    const shopId = typeof body.shopId === 'string' ? body.shopId : null;
    const planId = typeof body.planId === 'string' ? body.planId : null;
    if (!shopId || !planId) return null;

    const months = typeof body.months === 'number' && body.months > 0 ? body.months : 1;
    const periodEnd = new Date();
    periodEnd.setMonth(periodEnd.getMonth() + months);

    const cancel = body.cancel === true;
    return {
      eventId: typeof body.eventId === 'string' ? body.eventId : randomUUID(),
      type: cancel ? 'subscription_canceled' : 'subscription_active',
      shopId,
      planId,
      status: cancel ? 'canceled' : 'active',
      providerCustomerId: null,
      providerSubscriptionId: typeof body.reference === 'string' ? body.reference : null,
      currentPeriodEnd: periodEnd.toISOString(),
    };
  },
};
