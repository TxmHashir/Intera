/**
 * Access sessions.
 *
 *  - issueSession  (owner): mint a shareable code for one of the caller's own
 *                  READY products. Ownership-checked — without it, any signed-in
 *                  user could mint a working public link to any product by
 *                  guessing an id, and the session gate would do nothing.
 *  - listSessions  (owner): the shop's live/issued sessions, for the dashboard.
 *  - renew         (public, rate-limited): extend a customer-renewable timer
 *                  session. Every rule lives in renewSession() server-side; this
 *                  passes the code and nothing else (no client-supplied expiry).
 *
 * Author: Muhammad Hashir Javed
 */
import QRCode from 'qrcode';
import { asyncHandler, HttpError } from '../lib/http.js';
import { env } from '../config/env.js';
import { Product } from '../models/Product.js';
import { AccessSession } from '../models/AccessSession.js';
import { createTimerSession, renewSession, SESSION_DURATION_DAYS } from '../lib/sessions.js';

/** Public share URL for a code — points at the frontend SPA's /v/:code route. */
function shareUrl(code) {
  return `${env.clientUrl}/v/${code}`;
}

/** POST /api/sessions — issue a timer code for an owned, ready product. */
export const issueSession = asyncHandler(async (req, res) => {
  const productId = String(req.body.productId || '');
  if (!productId) throw new HttpError(400, 'productId is required');

  // Scoped to the caller's own shop, so another shop's product is simply "not
  // found" rather than a permission error that confirms the id exists.
  const product = await Product.findOne({ _id: productId, shop: req.shop._id })
    .select('_id status')
    .exec()
    .catch(() => null);

  if (!product) throw new HttpError(404, 'Product not found');
  if (product.status !== 'ready') {
    throw new HttpError(409, 'This product is still processing. Wait until it is ready to share it.');
  }

  const session = await createTimerSession(product._id);
  const url = shareUrl(session.code);
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 320 });

  res.status(201).json({
    code: session.code,
    url,
    qr,
    expiresAt: session.expiresAt,
    durationDays: SESSION_DURATION_DAYS,
  });
});

/** GET /api/sessions — sessions bound to the shop's products (newest first). */
export const listSessions = asyncHandler(async (req, res) => {
  const products = await Product.find({ shop: req.shop._id }).select('_id name').exec();
  const nameById = new Map(products.map((p) => [String(p._id), p.name]));
  const sessions = await AccessSession.find({ boundTo: { $in: products.map((p) => p._id) } })
    .sort({ issuedAt: -1 })
    .exec();

  const now = Date.now();
  res.json({
    sessions: sessions.map((s) => ({
      ...s.toJSON(),
      productName: nameById.get(String(s.boundTo)) ?? null,
      url: shareUrl(s.code),
      expired: s.policyType !== 'table_state' && (!s.expiresAt || new Date(s.expiresAt).getTime() <= now),
    })),
  });
});

/** GET /api/sessions/:code/qr — PNG QR for a code (owner, for printing). */
export const sessionQr = asyncHandler(async (req, res) => {
  const products = await Product.find({ shop: req.shop._id }).select('_id').exec();
  const session = await AccessSession.findOne({
    code: req.params.code,
    boundTo: { $in: products.map((p) => p._id) },
  }).exec();
  if (!session) throw new HttpError(404, 'Session not found');

  const png = await QRCode.toBuffer(shareUrl(session.code), { margin: 1, width: 600 });
  res.set('Content-Type', 'image/png');
  res.set('Cache-Control', 'private, max-age=300');
  res.send(png);
});

/** POST /api/sessions/:code/renew — public, rate-limited customer renewal. */
export const renew = asyncHandler(async (req, res) => {
  const result = await renewSession(req.params.code);
  if (!result.ok) {
    // Both failure modes return the same 404 on purpose: telling an anonymous
    // caller "does not exist" from "exists but you may not renew" would confirm
    // which guessed codes are real.
    throw new HttpError(404, 'That link cannot be renewed.');
  }
  res.json({ ok: true, expiresAt: result.session.expiresAt });
});
