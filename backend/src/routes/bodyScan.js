/**
 * /api/body-scan — proxy to the optional HMR 2.0 body-scan microservice.
 * Signed-in only (GPU time costs money); the single photo rides on `image`.
 * Author: Muhammad Hashir Javed
 */
import { Router } from 'express';
import { bodyScan, bodyScanCapability } from '../controllers/bodyScanController.js';
import { requireAuth } from '../middleware/auth.js';
import { imageUpload } from '../middleware/upload.js';

const router = Router();

router.get('/', requireAuth, bodyScanCapability);
router.post('/', requireAuth, imageUpload.single('image'), bodyScan);

export default router;
