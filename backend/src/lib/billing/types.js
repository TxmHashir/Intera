/**
 * Provider-agnostic billing interface (ported from Room Lens lib/billing/types.ts).
 *
 * The original plan assumed Stripe, which does not operate in Pakistan. Rather
 * than swap one hard-coded gateway for another, everything the rest of the app
 * touches goes through this shape: a local wallet (JazzCash, Easypaisa), a
 * Pakistani card gateway (Safepay, PayFast), or an international merchant of
 * record (Paddle, Lemon Squeezy) each become one adapter.
 *
 * The distinction that matters when choosing: a *subscription-native* gateway
 * bills the customer on a schedule by itself, while most local wallets only do
 * one-off charges. For the latter, `startCheckout` sells a fixed term and the
 * webhook extends `currentPeriodEnd` — there is no recurring mandate, so the
 * app prompts for renewal itself.
 *
 * A BillingProvider is a plain object:
 *   {
 *     name: string,
 *     recurring: boolean,
 *     async startCheckout({ shopId, plan, successUrl, cancelUrl, customerEmail })
 *        -> { redirectUrl, providerReference },
 *     async parseWebhook(req) -> BillingEvent | null,
 *   }
 *
 * parseWebhook reads the already-parsed `req.body` and `req.get(header)`.
 * Returning null means REJECT — a signature that did not verify, not merely an
 * event we ignore. Uninteresting-but-genuine events come back with
 * type 'ignored' so the caller can tell the two apart.
 *
 * A BillingEvent is:
 *   {
 *     eventId: string,          // stable id, used to reject replayed deliveries
 *     type: 'subscription_active' | 'subscription_updated'
 *         | 'subscription_canceled' | 'ignored',
 *     shopId: string | null,
 *     planId: string | null,
 *     status: SubscriptionStatus,
 *     providerCustomerId: string | null,
 *     providerSubscriptionId: string | null,
 *     currentPeriodEnd: string | null,   // ISO
 *   }
 *
 * Author: Muhammad Hashir Javed
 */
export class BillingError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BillingError';
  }
}
