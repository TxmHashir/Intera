/**
 * Registry of billing gateways (ported from Room Lens lib/billing/index.ts).
 *
 * Add a gateway by writing one adapter that satisfies the BillingProvider shape
 * (see types.js) and registering it here. Nothing else in the app needs to
 * change: the checkout route, webhook handler, entitlements, and billing
 * dashboard all talk to the interface rather than to a named provider.
 *
 * Author: Muhammad Hashir Javed
 */
import { billingEnv } from '../../config/env.js';
import { manualProvider } from './manual.js';
import { safepayProvider } from './safepay.js';
import { BillingError } from './types.js';

const providers = {
  safepay: safepayProvider,
  manual: manualProvider,
};

export function getBillingProvider() {
  const key = String(billingEnv().provider).toLowerCase();
  const provider = providers[key];
  if (!provider) {
    throw new BillingError(
      `Unknown billing provider "${key}". Registered: ${Object.keys(providers).join(', ')}.`,
    );
  }
  return provider;
}
