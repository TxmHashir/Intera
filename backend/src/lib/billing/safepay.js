/**
 * Safepay — Pakistani payment gateway (ported from Room Lens lib/billing/safepay.ts).
 *
 * Verified from Safepay's own documentation and SDKs:
 *   · API hosts: https://sandbox.api.getsafepay.com and https://api.getsafepay.com
 *   · Checkout is a two-step flow — mint a token, then redirect to the hosted
 *     page with that token plus order_id, source, success_url and cancel_url.
 *   · Webhook signatures arrive in the `X-SFPY-SIGNATURE` header and are the
 *     lowercase hex HMAC-SHA256 of the transaction *tracker* string, keyed with
 *     the webhook secret.
 *
 * Two things could NOT be confirmed from public documentation and are marked
 * below. Both surface immediately in a sandbox transaction, so run one before
 * going live:
 *   1. the exact token endpoint path (INIT_PATH)
 *   2. whether `amount` is in rupees or paisa (SAFEPAY_AMOUNT_UNIT)
 *
 * Author: Muhammad Hashir Javed
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { billingEnv } from '../../config/env.js';
import { BillingError } from './types.js';

const SANDBOX_CHECKOUT = 'https://sandbox.getsafepay.com/embedded';
const PRODUCTION_CHECKOUT = 'https://getsafepay.com/embedded';

/**
 * UNVERIFIED. This is the path Safepay's classic integration uses to mint a
 * payment token. If a sandbox call returns 404, check the current docs — the
 * rest of this adapter does not depend on it.
 */
const INIT_PATH = '/order/v1/init';

function config() {
  const cfg = billingEnv();
  if (!cfg.safepayApiKey) throw new BillingError('SAFEPAY_API_KEY is not set.');

  const apiBase = cfg.safepayApiBase;
  const sandbox = apiBase.includes('sandbox');

  return {
    apiKey: cfg.safepayApiKey,
    webhookSecret: cfg.safepayWebhookSecret,
    // UNVERIFIED unit — see file header. getting it wrong bills every customer
    // 100x too much or too little. Confirm with one sandbox charge.
    amountUnit: cfg.safepayAmountUnit === 'major' ? 'major' : 'minor',
    apiBase,
    checkoutBase: sandbox ? SANDBOX_CHECKOUT : PRODUCTION_CHECKOUT,
  };
}

export const safepayProvider = {
  name: 'safepay',

  /**
   * False deliberately. This adapter implements Safepay's one-off charge flow,
   * which is the part documented end to end. Each successful payment extends the
   * shop's period by a month; there is no stored mandate, so the app prompts for
   * renewal rather than relying on the gateway to re-charge.
   */
  recurring: false,

  async startCheckout(request) {
    const { apiKey, apiBase, checkoutBase, amountUnit } = config();

    const amount =
      amountUnit === 'minor' ? request.plan.priceMinor : request.plan.priceMinor / 100;

    const response = await fetch(`${apiBase}${INIT_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merchant_api_key: apiKey,
        intent: 'CYBERSOURCE',
        mode: 'payment',
        currency: request.plan.currency,
        amount,
      }),
    });

    if (!response.ok) {
      throw new BillingError(
        `Safepay rejected the token request (HTTP ${response.status}). Verify INIT_PATH in lib/billing/safepay.js.`,
      );
    }

    const payload = await response.json();
    const token = payload?.data?.token ?? payload?.token;
    if (!token) throw new BillingError('Safepay returned no payment token.');

    const checkoutUrl = new URL(checkoutBase);
    checkoutUrl.searchParams.set('beacon', token);
    // The shop id travels as the order reference — it is what the webhook uses
    // to find the shop, since Safepay echoes it back rather than tracking our
    // internal ids. The plan rides along so the callback knows what was bought.
    checkoutUrl.searchParams.set('order_id', `${request.shopId}:${request.plan.id}`);
    checkoutUrl.searchParams.set('source', 'custom');
    checkoutUrl.searchParams.set('webhooks', 'true');
    checkoutUrl.searchParams.set('success_url', request.successUrl);
    checkoutUrl.searchParams.set('cancel_url', request.cancelUrl);

    return { redirectUrl: checkoutUrl.toString(), providerReference: token };
  },

  async parseWebhook(req) {
    const { webhookSecret } = config();

    // No secret configured means no way to tell a real callback from a forged
    // one, and a forged one grants a paid plan. Reject.
    if (!webhookSecret) return null;

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const data = body.data && typeof body.data === 'object' ? body.data : body;

    const tracker = asString(data.tracker) ?? asString(body.tracker);
    if (!tracker) return null;

    // Safepay signs the tracker string itself, not the whole body.
    const expected = createHmac('sha256', webhookSecret).update(tracker).digest('hex');
    const provided = req.get('x-sfpy-signature') ?? asString(data.signature) ?? '';
    if (!safeEqual(provided, expected)) return null;

    // order_id was set to "<shopId>:<planId>" when checkout started.
    const orderId = asString(data.order_id) ?? asString(body.order_id) ?? '';
    const [shopId, planId] = orderId.split(':');

    const state = (asString(data.state) ?? asString(body.state) ?? '').toUpperCase();

    // Anything that is not an outright success leaves the subscription alone.
    // Marking a shop active on a pending or failed charge would hand out a paid
    // plan for free.
    if (state && state !== 'TRACKER_ENDED' && state !== 'COMPLETED' && state !== 'PAID') {
      return {
        eventId: tracker,
        type: 'ignored',
        shopId: null,
        planId: null,
        status: 'incomplete',
        providerCustomerId: null,
        providerSubscriptionId: tracker,
        currentPeriodEnd: null,
      };
    }

    // One month of access per successful charge. There is no mandate, so this
    // is a fixed term, not a renewal.
    const periodEnd = new Date();
    periodEnd.setMonth(periodEnd.getMonth() + 1);

    return {
      // The tracker is unique per transaction — exactly what the replay guard needs.
      eventId: tracker,
      type: 'subscription_active',
      shopId: shopId || null,
      planId: planId || null,
      status: 'active',
      providerCustomerId: null,
      providerSubscriptionId: tracker,
      currentPeriodEnd: periodEnd.toISOString(),
    };
  },
};

function asString(value) {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Constant-time compare, so an attacker cannot narrow the signature one byte
 *  at a time by measuring response latency. */
function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
