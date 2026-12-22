/**
 * Authentication + shop-scoping middleware.
 *
 * Room Lens relied on Postgres row-level security to scope every query to the
 * caller's own shop. There is no RLS in Mongo, so that scoping becomes explicit
 * here: `requireAuth` establishes who the caller is, `requireShop` loads (and
 * thereby proves ownership of) their one shop, and controllers filter every
 * query by `req.shop._id`. The gate is application code — the same philosophy
 * as the access-session design, applied to the dashboard.
 *
 * Author: Muhammad Hashir Javed
 */
import { AUTH_COOKIE, verifyToken } from '../lib/auth.js';
import { HttpError } from '../lib/http.js';
import { User } from '../models/User.js';
import { Shop } from '../models/Shop.js';

/** Populates req.user from the auth cookie (or Bearer token); 401 if absent/invalid. */
export async function requireAuth(req, _res, next) {
  try {
    const bearer = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7)
      : null;
    const token = req.cookies?.[AUTH_COOKIE] || bearer;
    if (!token) throw new HttpError(401, 'Not signed in');

    let payload;
    try {
      payload = verifyToken(token);
    } catch {
      throw new HttpError(401, 'Session expired. Sign in again.');
    }

    const user = await User.findById(payload.sub).exec();
    if (!user) throw new HttpError(401, 'Account no longer exists');

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Loads the caller's shop onto req.shop. Requires requireAuth to have run.
 * 404 (shop_required) when the user has signed in but not completed onboarding,
 * so the frontend can route them to the create-shop screen.
 */
export async function requireShop(req, _res, next) {
  try {
    const shop = await Shop.findOne({ owner: req.user._id }).exec();
    if (!shop) throw new HttpError(404, 'No shop yet', { code: 'shop_required' });
    req.shop = shop;
    next();
  } catch (err) {
    next(err);
  }
}
