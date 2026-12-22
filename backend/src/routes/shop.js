/**
 * /api/shop routes.
 * Author: Muhammad Hashir Javed
 */
import { Router } from 'express';
import { getMyShop, createShop, updateShop } from '../controllers/shopController.js';
import { requireAuth, requireShop } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, getMyShop);
router.post('/', requireAuth, createShop);
router.patch('/', requireAuth, requireShop, updateShop);

export default router;
