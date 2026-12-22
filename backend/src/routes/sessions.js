/**
 * /api/sessions routes.
 *   POST   /                 issue a code (owner)
 *   GET    /                 list the shop's sessions (owner)
 *   GET    /:code/qr         QR PNG for a code (owner)
 *   POST   /:code/renew      renew (public, rate-limited)
 * Author: Muhammad Hashir Javed
 */
import { Router } from 'express';
import { issueSession, listSessions, sessionQr, renew } from '../controllers/sessionsController.js';
import { requireAuth, requireShop } from '../middleware/auth.js';
import { rateLimiter } from '../lib/rateLimit.js';

const router = Router();

// Public renewal, before the auth guard. Rate-limited per the scope note in lib/rateLimit.js.
router.post('/:code/renew', rateLimiter('renew', { limit: 20, windowMs: 60_000 }), renew);

router.post('/', requireAuth, requireShop, issueSession);
router.get('/', requireAuth, requireShop, listSessions);
router.get('/:code/qr', requireAuth, requireShop, sessionQr);

export default router;
