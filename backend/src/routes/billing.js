/**
 * /api/billing routes.
 *   GET  /plans      public plan catalogue (pricing page)
 *   GET  /           owner's entitlements + current plan
 *   POST /checkout   start a checkout for the owner's shop
 * The gateway callback lives at /api/webhooks/billing (see routes/webhooks.js).
 *
 * Author: Muhammad Hashir Javed
 */
import { Router } from 'express';
import { listPlans, getBilling, startCheckout } from '../controllers/billingController.js';
import { requireAuth, requireShop } from '../middleware/auth.js';

const router = Router();

// Public: the pricing page reads this without signing in.
router.get('/plans', listPlans);

// Owner-scoped.
router.get('/', requireAuth, requireShop, getBilling);
router.post('/checkout', requireAuth, requireShop, startCheckout);

export default router;
