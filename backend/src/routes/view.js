/**
 * /api/view — public AR-viewing resolution by access code.
 * Author: Muhammad Hashir Javed
 */
import { Router } from 'express';
import { viewByCode } from '../controllers/viewController.js';
import { rateLimiter } from '../lib/rateLimit.js';

const router = Router();

// Public and unauthenticated — a brake on scanner probes / enumeration.
router.get('/:code', rateLimiter('view', { limit: 60, windowMs: 60_000 }), viewByCode);

export default router;
