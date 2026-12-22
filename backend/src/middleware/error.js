/**
 * Central error + 404 handling.
 * Author: Muhammad Hashir Javed
 */
import { HttpError } from '../lib/http.js';
import { env } from '../config/env.js';

export function notFound(_req, res) {
  res.status(404).json({ error: 'Not found' });
}

// eslint-disable-next-line no-unused-vars -- Express needs the 4-arg signature.
export function errorHandler(err, _req, res, _next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...(err.details || {}) });
  }

  // Mongoose validation / cast / duplicate-key → 400/409 with a readable message.
  if (err?.name === 'ValidationError') {
    return res.status(400).json({ error: 'Validation failed', details: err.message });
  }
  if (err?.name === 'CastError') {
    return res.status(400).json({ error: 'Malformed id' });
  }
  if (err?.code === 11000) {
    return res.status(409).json({ error: 'Already exists', keys: Object.keys(err.keyValue || {}) });
  }

  console.error('[error]', err);
  res.status(500).json({
    error: 'Something went wrong',
    ...(env.isProd ? {} : { detail: String(err?.message || err) }),
  });
}
