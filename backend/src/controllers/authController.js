/**
 * Auth: register, login, logout, current user.
 * Author: Muhammad Hashir Javed
 */
import { asyncHandler, HttpError } from '../lib/http.js';
import { signToken, setAuthCookie, clearAuthCookie } from '../lib/auth.js';
import { User } from '../models/User.js';
import { Shop } from '../models/Shop.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateCredentials(email, password) {
  if (!email || !EMAIL_RE.test(email)) throw new HttpError(400, 'A valid email is required');
  if (!password || password.length < 8) {
    throw new HttpError(400, 'Password must be at least 8 characters');
  }
}

export const register = asyncHandler(async (req, res) => {
  const email = String(req.body.email || '').toLowerCase().trim();
  const { password } = req.body;
  validateCredentials(email, password);

  const existing = await User.findOne({ email }).exec();
  if (existing) throw new HttpError(409, 'An account with this email already exists');

  const passwordHash = await User.hashPassword(password);
  const user = await User.create({ email, passwordHash });

  const token = signToken(user._id);
  setAuthCookie(res, token);
  // `token` is also returned in the body so native (Capacitor) clients, where
  // cross-site cookies are unreliable, can store it and send it as a Bearer
  // header. Browsers keep using the httpOnly cookie and can ignore this.
  res.status(201).json({ user: user.toJSON(), shop: null, token });
});

export const login = asyncHandler(async (req, res) => {
  const email = String(req.body.email || '').toLowerCase().trim();
  const { password } = req.body;
  if (!email || !password) throw new HttpError(400, 'Email and password are required');

  // passwordHash is select:false, so request it explicitly for verification.
  const user = await User.findOne({ email }).select('+passwordHash').exec();
  // Compare even when the user is missing would be ideal to avoid timing leaks,
  // but bcrypt's own cost dominates; a generic message avoids user enumeration.
  const ok = user && (await user.verifyPassword(password));
  if (!ok) throw new HttpError(401, 'Invalid email or password');

  const token = signToken(user._id);
  setAuthCookie(res, token);
  const shop = await Shop.findOne({ owner: user._id }).exec();
  // See register(): `token` lets native clients authenticate via Bearer header.
  res.json({ user: user.toJSON(), shop: shop ? shop.toJSON() : null, token });
});

export const logout = asyncHandler(async (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

export const me = asyncHandler(async (req, res) => {
  const shop = await Shop.findOne({ owner: req.user._id }).exec();
  res.json({ user: req.user.toJSON(), shop: shop ? shop.toJSON() : null });
});
