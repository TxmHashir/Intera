/**
 * Products: the owner's own catalog. Every query is scoped to req.shop, which
 * is the MERN stand-in for Room Lens's row-level security.
 *
 * Phase 2 covers CRUD + hand-uploaded thumbnails and models. Photo-to-3D
 * reconstruction (status 'processing' → 'ready') is wired in Phase 4.
 *
 * Author: Muhammad Hashir Javed
 */
import path from 'node:path';
import { asyncHandler, HttpError } from '../lib/http.js';
import { Product } from '../models/Product.js';
import { ProductPhoto } from '../models/ProductPhoto.js';
import { AccessSession } from '../models/AccessSession.js';
import {
  saveObject,
  deletePrefix,
  publicThumbnailUrl,
  createSignedModelUrl,
  THUMBNAILS_BUCKET,
  MODELS_BUCKET,
} from '../lib/storage.js';
import { getEntitlements } from '../lib/billing/entitlements.js';

/** Shapes a product for the owner dashboard: public thumbnail URL always, and a
 *  short-lived signed model URL so the owner can preview their own asset. */
function serialize(product, { withModel = false } = {}) {
  const json = product.toJSON();
  json.thumbnailUrl = publicThumbnailUrl(product.thumbnailUrl);
  if (withModel) {
    json.modelUrl = createSignedModelUrl(product.modelPath);
    json.iosModelUrl = createSignedModelUrl(product.iosModelPath);
  }
  // Never leak the raw internal storage paths to a client.
  delete json.modelPath;
  delete json.iosModelPath;
  return json;
}

function ownedProduct(req) {
  return Product.findOne({ _id: req.params.id, shop: req.shop._id }).exec();
}

/** GET /api/products — own catalog, newest first. */
export const listProducts = asyncHandler(async (req, res) => {
  const products = await Product.find({ shop: req.shop._id }).sort({ createdAt: -1 }).exec();
  res.json({ products: products.map((p) => serialize(p)) });
});

/** GET /api/products/:id — one product with a signed preview URL. */
export const getProduct = asyncHandler(async (req, res) => {
  const product = await ownedProduct(req);
  if (!product) throw new HttpError(404, 'Product not found');
  res.json({ product: serialize(product, { withModel: true }) });
});

/** POST /api/products — create. Accepts optional thumbnail + model files; with a
 *  model it is immediately 'ready', otherwise 'processing' (awaiting a 3D model). */
export const createProduct = asyncHandler(async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) throw new HttpError(400, 'Product name is required');

  // Enforce the plan's product ceiling. Entitlements are derived from the
  // Subscription document, so a lapsed shop falls back to trial limits.
  const entitlements = await getEntitlements(req.shop._id);
  if (!entitlements.canAddProduct) {
    throw new HttpError(
      403,
      `Your ${entitlements.plan.name} plan allows ${entitlements.productLimit} products. Upgrade to add more.`,
    );
  }

  const product = await Product.create({
    shop: req.shop._id,
    name,
    sku: req.body.sku ? String(req.body.sku).trim() : null,
    dimensions: req.body.dimensions ? String(req.body.dimensions).trim() : null,
    status: 'processing',
  });

  const thumb = req.files?.thumbnail?.[0];
  const model = req.files?.model?.[0];
  if (thumb) product.thumbnailUrl = await storeThumbnail(req.shop._id, product._id, thumb);
  if (model) {
    product.modelPath = await storeModel(req.shop._id, product._id, model);
    product.status = 'ready';
  }
  if (thumb || model) await product.save();

  res.status(201).json({ product: serialize(product, { withModel: true }) });
});

/** PATCH /api/products/:id — update fields and/or replace thumbnail/model. */
export const updateProduct = asyncHandler(async (req, res) => {
  const product = await ownedProduct(req);
  if (!product) throw new HttpError(404, 'Product not found');

  if (req.body.name != null) product.name = String(req.body.name).trim();
  if (req.body.sku !== undefined) product.sku = req.body.sku ? String(req.body.sku).trim() : null;
  if (req.body.dimensions !== undefined) {
    product.dimensions = req.body.dimensions ? String(req.body.dimensions).trim() : null;
  }

  const thumb = req.files?.thumbnail?.[0];
  const model = req.files?.model?.[0];
  if (thumb) product.thumbnailUrl = await storeThumbnail(req.shop._id, product._id, thumb);
  if (model) {
    product.modelPath = await storeModel(req.shop._id, product._id, model);
    product.status = 'ready';
    product.reconstructionError = null;
  }

  await product.save();
  res.json({ product: serialize(product, { withModel: true }) });
});

/** DELETE /api/products/:id — product + its storage, photos and sessions. */
export const deleteProduct = asyncHandler(async (req, res) => {
  const product = await ownedProduct(req);
  if (!product) throw new HttpError(404, 'Product not found');

  const prefix = `${req.shop._id}/${product._id}`;
  await Promise.all([
    deletePrefix(THUMBNAILS_BUCKET, prefix),
    deletePrefix(MODELS_BUCKET, prefix),
    ProductPhoto.deleteMany({ product: product._id }).exec(),
    // Sessions are polymorphic (boundTo has no ref), so clean them up explicitly.
    AccessSession.deleteMany({ boundTo: product._id }).exec(),
  ]);
  await product.deleteOne();
  res.json({ ok: true });
});

async function storeThumbnail(shopId, productId, file) {
  const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
  const objectPath = `${shopId}/${productId}/thumb${ext}`;
  await saveObject(THUMBNAILS_BUCKET, objectPath, file.buffer);
  return objectPath;
}

async function storeModel(shopId, productId, file) {
  const ext = path.extname(file.originalname).toLowerCase() || '.glb';
  const objectPath = `${shopId}/${productId}/model${ext}`;
  await saveObject(MODELS_BUCKET, objectPath, file.buffer);
  return objectPath;
}
