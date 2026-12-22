/**
 * What a shop is currently allowed to do (ported from Room Lens
 * lib/billing/entitlements.ts).
 *
 * Derived from the Subscription document rather than from Shop.subscriptionStatus,
 * which is a denormalised convenience field and can lag behind the webhook.
 *
 * Author: Muhammad Hashir Javed
 */
import { PLANS, isPlanId } from './plans.js';
import { Subscription } from '../../models/Subscription.js';
import { Product } from '../../models/Product.js';

/** Statuses that still grant access. `past_due` deliberately does: cutting a
 *  shop off the moment a card fails loses more customers than it saves. */
const ACTIVE_STATUSES = new Set(['trialing', 'active', 'past_due']);

export async function getEntitlements(shopId) {
  const [subscription, productCount] = await Promise.all([
    Subscription.findOne({ shop: shopId }).exec(),
    Product.countDocuments({ shop: shopId }).exec(),
  ]);

  const status = subscription?.status ?? 'trialing';
  const entitled = ACTIVE_STATUSES.has(status);

  // An unrecognised or lapsed plan falls back to trial limits rather than to
  // unlimited. Failing open here would mean a cancelled shop keeps full access.
  const planId =
    entitled && subscription?.plan && isPlanId(subscription.plan) ? subscription.plan : 'trial';
  const plan = PLANS[planId];

  const renewsAt = subscription?.currentPeriodEnd ?? subscription?.renewsAt ?? null;

  return {
    plan,
    status,
    productLimit: plan.productLimit,
    productCount,
    canAddProduct: plan.productLimit === null || productCount < plan.productLimit,
    renewsAt: renewsAt ? new Date(renewsAt).toISOString() : null,
  };
}
