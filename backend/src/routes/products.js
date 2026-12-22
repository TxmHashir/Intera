/**
 * /api/products routes. All owner-scoped (requireAuth + requireShop).
 * Author: Muhammad Hashir Javed
 */
import { Router } from 'express';
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
} from '../controllers/productController.js';
import {
  uploadPhotos,
  clearPhotos,
  processProduct,
  getStatus,
} from '../controllers/reconstructionController.js';
import { requireAuth, requireShop } from '../middleware/auth.js';
import { productAssetsUpload, photosUpload } from '../middleware/upload.js';

// Optional thumbnail image and/or model file on create/update, validated per field.
const assets = productAssetsUpload.fields([
  { name: 'thumbnail', maxCount: 1 },
  { name: 'model', maxCount: 1 },
]);

const router = Router();

router.use(requireAuth, requireShop);

router.get('/', listProducts);
router.get('/:id', getProduct);
router.post('/', assets, createProduct);
router.patch('/:id', assets, updateProduct);
router.delete('/:id', deleteProduct);

// Reconstruction pipeline (Phase 4).
router.post('/:id/photos', photosUpload.array('photos', 300), uploadPhotos);
router.delete('/:id/photos', clearPhotos);
router.post('/:id/process', processProduct);
router.get('/:id/status', getStatus);

export default router;
