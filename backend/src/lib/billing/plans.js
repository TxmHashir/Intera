/**
 * Plan catalogue (ported from Room Lens lib/billing/plans.ts).
 *
 * Prices are held in minor units (paisa for PKR) because every payment gateway
 * worth using takes integers, and floating-point currency is a bug waiting for
 * a rounding error. Set real numbers before launch.
 *
 * Author: Muhammad Hashir Javed
 */
export const CURRENCY = 'PKR';

/** @typedef {'trial'|'starter'|'studio'|'scale'} PlanId */

export const PLANS = {
  trial: {
    id: 'trial',
    name: 'Trial',
    priceMinor: 0,
    currency: CURRENCY,
    productLimit: 5,
    blurb: 'Enough to scan a few pieces and see whether customers actually use it.',
    features: ['5 products', 'Unlimited access codes', 'Photo-to-3D scanning'],
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    priceMinor: 250_000,
    currency: CURRENCY,
    productLimit: 25,
    blurb: 'For a single showroom with a working catalogue.',
    features: ['25 products', 'Unlimited access codes', 'Scan analytics'],
  },
  studio: {
    id: 'studio',
    name: 'Studio',
    priceMinor: 750_000,
    currency: CURRENCY,
    productLimit: 150,
    blurb: 'For a full catalogue and a team keeping it current.',
    features: ['150 products', 'Scan analytics', 'Priority reconstruction'],
  },
  scale: {
    id: 'scale',
    name: 'Scale',
    priceMinor: 2_000_000,
    currency: CURRENCY,
    productLimit: null,
    blurb: 'For multi-branch retailers and agencies running client catalogues.',
    features: ['Unlimited products', 'Scan analytics', 'Priority support'],
  },
};

/** Plans a customer can actually buy — the trial is granted, not purchased. */
export const PURCHASABLE_PLANS = [PLANS.starter, PLANS.studio, PLANS.scale];

export function isPlanId(value) {
  return typeof value === 'string' && value in PLANS;
}

export function formatPrice(plan) {
  if (plan.priceMinor === 0) return 'Free';
  const major = plan.priceMinor / 100;
  return `${plan.currency} ${major.toLocaleString('en-PK')}`;
}
