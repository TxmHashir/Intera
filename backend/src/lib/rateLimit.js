/**
 * A minimal in-process fixed-window rate limiter, ported from Room Lens.
 *
 * Scope, stated plainly: this counts requests in the memory of a single server
 * instance. Across several instances the effective limit multiplies. It is here
 * because the public, unauthenticated endpoints (code renewal, body-scan) need
 * *a* limit; back it with Redis before scaling out and keep this interface.
 *
 * Author: Muhammad Hashir Javed
 */
const windows = new Map();
const MAX_TRACKED_KEYS = 10_000;

export function rateLimit(key, { limit, windowMs }) {
  const now = Date.now();
  const existing = windows.get(key);

  if (!existing || existing.resetAt <= now) {
    if (windows.size >= MAX_TRACKED_KEYS) {
      for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
      if (windows.size >= MAX_TRACKED_KEYS) windows.clear();
    }
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.count >= limit) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Best-effort client identifier from proxy headers. Trivially spoofable unless
 * a trusted proxy sets them — a speed bump for casual abuse, never an identity.
 */
export function clientKey(req, prefix) {
  const forwarded = req.headers['x-forwarded-for'];
  const ip =
    (typeof forwarded === 'string' && forwarded.split(',')[0]?.trim()) ||
    req.headers['x-real-ip'] ||
    req.ip ||
    'unknown';
  return `${prefix}:${ip}`;
}

/** Express middleware factory wrapping rateLimit. */
export function rateLimiter(prefix, options) {
  return (req, res, next) => {
    const result = rateLimit(clientKey(req, prefix), options);
    if (!result.allowed) {
      res.set('Retry-After', String(result.retryAfterSeconds));
      return res.status(429).json({ error: 'Too many requests. Try again shortly.' });
    }
    next();
  };
}
