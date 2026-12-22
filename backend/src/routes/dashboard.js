/**
 * /api/dashboard route.
 * Author: Tayab
 */
import { Router } from 'express';
import { getDashboard } from '../controllers/dashboardController.js';
import { requireAuth, requireShop } from '../middleware/auth.js';

const router = Router();
router.get('/', requireAuth, requireShop, getDashboard);
export default router;
