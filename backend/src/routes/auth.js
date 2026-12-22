/**
 * /api/auth routes.
 * Author: Muhammad Hashir Javed
 */
import { Router } from 'express';
import { register, login, logout, me } from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { rateLimiter } from '../lib/rateLimit.js';

const router = Router();

// Credential endpoints are public and abusable — cap attempts per IP.
const authLimiter = rateLimiter('auth', { limit: 20, windowMs: 60_000 });

router.post('/register', authLimiter, register);
router.post('/login', authLimiter, login);
router.post('/logout', logout);
router.get('/me', requireAuth, me);

export default router;
