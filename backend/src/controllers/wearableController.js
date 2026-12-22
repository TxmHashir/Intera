/**
 * Wearables: the owner's virtual try-on catalogue (migration 007).
 *
 * A wearable is a small .glb or a transparent cut-out image, stored in the
 * PUBLIC wearables area and loaded straight into WebGL on the try-on page — no
 * signing, like thumbnails. Per-asset calibration (scale + x/y offset) lives on
 * the row and is dialled in once on the try-on page, then reused for every
 * customer.
 *
 * Unlike Room Lens's browser-to-Storage upload, here the asset rides along with
 * the create/update request (multer, memory → storage layer), so one authored
 * endpoint covers draft + upload + finalize.
 *
 * Author: Muhammad Hashir Javed
 */
import path from 'node:path';
import { asyncHandler, HttpError } from '../lib/http.js';
import { Wearable, WEARABLE_TYPES } from '../models/Wearable.js';
import {
  saveObject,
  deletePrefix,
  publicWearableUrl,
  WEARABLES_BUCKET,
} from '../lib/storage.js';

/** Shapes a wearable for the dashboard + try-on page: public asset URL always. */
function serialize(w) {
  const json = w.toJSON();
  json.assetUrl = publicWearableUrl(w.assetPath);
  // Keep the raw path too — the try-on page needs the extension to pick a loader.
  json.assetPath = w.assetPath;
  return json;
}

function ownedWearable(req) {
  return Wearable.findOne({ _id: req.params.id, shop: req.shop._id }).exec();
}

/** Writes the uploaded asset and returns its storage path. */
async function storeAsset(shopId, wearableId, file) {
  const ext = path.extname(file.originalname).toLowerCase() || '.png';
  const objectPath = `${shopId}/${wearableId}/asset${ext}`;
  await saveObject(WEARABLES_BUCKET, objectPath, file.buffer);
  return objectPath;
}

/** GET /api/wearables — own try-on catalogue, newest first. */
export const listWearables = asyncHandler(async (req, res) => {
  const wearables = await Wearable.find({ shop: req.shop._id }).sort({ createdAt: -1 }).exec();
  res.json({ wearables: wearables.map(serialize) });
});

/** POST /api/wearables — create with an optional asset file (field `asset`). */
export const createWearable = asyncHandler(async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) throw new HttpError(400, 'Give the item a name.');

  const type = String(req.body.type || '').trim();
  if (!WEARABLE_TYPES.includes(type)) {
    throw new HttpError(400, `Type must be one of: ${WEARABLE_TYPES.join(', ')}`);
  }

  const wearable = await Wearable.create({ shop: req.shop._id, name, type });

  const file = req.file;
  if (file) {
    wearable.assetPath = await storeAsset(req.shop._id, wearable._id, file);
    await wearable.save();
  }

  res.status(201).json({ wearable: serialize(wearable) });
});

/**
 * PATCH /api/wearables/:id — update name/type, the calibration (scale, offsetX,
 * offsetY), and/or replace the asset file. The try-on page saves calibration
 * here after lining an item up on a face.
 */
export const updateWearable = asyncHandler(async (req, res) => {
  const wearable = await ownedWearable(req);
  if (!wearable) throw new HttpError(404, 'Wearable not found');

  if (req.body.name != null) {
    const name = String(req.body.name).trim();
    if (!name) throw new HttpError(400, 'Name cannot be empty.');
    wearable.name = name;
  }
  if (req.body.type != null) {
    const type = String(req.body.type).trim();
    if (!WEARABLE_TYPES.includes(type)) {
      throw new HttpError(400, `Type must be one of: ${WEARABLE_TYPES.join(', ')}`);
    }
    wearable.type = type;
  }

  // Calibration — accept any subset; ignore non-numbers rather than zeroing them.
  for (const key of ['scale', 'offsetX', 'offsetY']) {
    if (req.body[key] !== undefined) {
      const n = Number(req.body[key]);
      if (Number.isFinite(n)) wearable[key] = n;
    }
  }

  if (req.file) {
    wearable.assetPath = await storeAsset(req.shop._id, wearable._id, req.file);
  }

  await wearable.save();
  res.json({ wearable: serialize(wearable) });
});

/** DELETE /api/wearables/:id — row + its stored asset. */
export const deleteWearable = asyncHandler(async (req, res) => {
  const wearable = await ownedWearable(req);
  if (!wearable) throw new HttpError(404, 'Wearable not found');

  await deletePrefix(WEARABLES_BUCKET, `${req.shop._id}/${wearable._id}`);
  await wearable.deleteOne();
  res.json({ ok: true });
});
