/**
 * /api/wearables routes. All owner-scoped (requireAuth + requireShop).
 * The asset file (a .glb or a transparent image) rides on the `asset` field.
 * Author: Muhammad Hashir Javed
 */
import { Router } from 'express';
import {
  listWearables,
  createWearable,
  updateWearable,
  deleteWearable,
} from '../controllers/wearableController.js';
import { requireAuth, requireShop } from '../middleware/auth.js';
import { wearableUpload } from '../middleware/upload.js';

const router = Router();

router.use(requireAuth, requireShop);

router.get('/', listWearables);
router.post('/', wearableUpload.single('asset'), createWearable);
router.patch('/:id', wearableUpload.single('asset'), updateWearable);
router.delete('/:id', deleteWearable);

export default router;
