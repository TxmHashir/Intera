/**
 * /api/webhooks — public provider callbacks (secret-checked inside each handler).
 * Author: Muhammad Hashir Javed
 */
import { Router } from 'express';
import { webhook as reconstructionWebhook } from '../controllers/reconstructionController.js';
import { webhook as billingWebhook } from '../controllers/billingController.js';

const router = Router();

router.post('/reconstruction', reconstructionWebhook);
router.post('/billing', billingWebhook);

export default router;
