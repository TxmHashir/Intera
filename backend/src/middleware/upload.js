/**
 * Multer upload configs. Files are held in memory, then written through the
 * storage layer (so the same code path works for local disk or GridFS).
 * Author: Muhammad Hashir Javed
 */
import multer from 'multer';
import { HttpError } from '../lib/http.js';

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MODEL_EXT = /\.(glb|gltf|usdz)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

/** Thumbnails & wearable PNGs: images only, up to 8 MB. */
export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    if (IMAGE_TYPES.has(file.mimetype) || IMAGE_EXT.test(file.originalname)) cb(null, true);
    else cb(new HttpError(400, 'Only JPEG, PNG or WebP images are allowed'));
  },
});

/** 3D model files: .glb/.gltf/.usdz, up to 64 MB. */
export const modelUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 64 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    if (MODEL_EXT.test(file.originalname)) cb(null, true);
    else cb(new HttpError(400, 'Only .glb, .gltf or .usdz model files are allowed'));
  },
});

/** Wearable assets accept either a model or an image (glasses/top/bottom vs shoes). */
export const wearableUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 64 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    if (MODEL_EXT.test(file.originalname) || IMAGE_EXT.test(file.originalname)) cb(null, true);
    else cb(new HttpError(400, 'Wearables accept .glb/.gltf or an image'));
  },
});

/** Product create/update: a `thumbnail` field (image) and/or a `model` field
 *  (3D file), validated per field name. */
export const productAssetsUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 64 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    if (file.fieldname === 'thumbnail') {
      if (IMAGE_TYPES.has(file.mimetype) || IMAGE_EXT.test(file.originalname)) return cb(null, true);
      return cb(new HttpError(400, 'Thumbnail must be a JPEG, PNG or WebP image'));
    }
    if (file.fieldname === 'model') {
      if (MODEL_EXT.test(file.originalname)) return cb(null, true);
      return cb(new HttpError(400, 'Model must be a .glb, .gltf or .usdz file'));
    }
    return cb(new HttpError(400, `Unexpected file field: ${file.fieldname}`));
  },
});

/** Source photos for reconstruction: many images at once, up to 20 MB each. */
export const photosUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 300 },
  fileFilter(_req, file, cb) {
    if (IMAGE_TYPES.has(file.mimetype) || IMAGE_EXT.test(file.originalname)) cb(null, true);
    else cb(new HttpError(400, 'Photos must be JPEG, PNG or WebP'));
  },
});
