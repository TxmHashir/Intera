/**
 * Shop: onboarding (create), read, update. One shop per owner.
 * Author: Muhammad Hashir Javed
 */
import { asyncHandler, HttpError } from '../lib/http.js';
import { Shop } from '../models/Shop.js';

/** GET /api/shop — the caller's shop, or null if not onboarded. */
export const getMyShop = asyncHandler(async (req, res) => {
  const shop = await Shop.findOne({ owner: req.user._id }).exec();
  res.json({ shop: shop ? shop.toJSON() : null });
});

/** POST /api/shop — onboarding. The unique index on owner is the real guard
 *  against a double-submitted form creating two shops. */
export const createShop = asyncHandler(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const category = String(req.body.category || '').trim();
  const contact = req.body.contact ? String(req.body.contact).trim() : null;
  if (!name) throw new HttpError(400, 'Shop name is required');
  if (!category) throw new HttpError(400, 'Shop category is required');

  const existing = await Shop.findOne({ owner: req.user._id }).exec();
  if (existing) throw new HttpError(409, 'You already have a shop', { shop: existing.toJSON() });

  const shop = await Shop.create({ owner: req.user._id, name, category, contact });
  res.status(201).json({ shop: shop.toJSON() });
});

/** PATCH /api/shop — update own shop profile. */
export const updateShop = asyncHandler(async (req, res) => {
  const updates = {};
  if (req.body.name != null) updates.name = String(req.body.name).trim();
  if (req.body.category != null) updates.category = String(req.body.category).trim();
  if (req.body.contact !== undefined) {
    updates.contact = req.body.contact ? String(req.body.contact).trim() : null;
  }
  Object.assign(req.shop, updates);
  await req.shop.save();
  res.json({ shop: req.shop.toJSON() });
});
