/**
 * Public, unauthenticated AR viewing — the MERN equivalent of Room Lens's
 * force-dynamic /v/[code] page, as a JSON endpoint the SPA renders.
 *
 * Never cached, for two independent reasons: the session check must run against
 * the live database on every request (a cached reply would serve a product
 * after its code expired), and the signed model URLs live only minutes (a
 * cached reply would hand out dead links).
 *
 * Author: Muhammad Hashir Javed
 */
import { asyncHandler } from '../lib/http.js';
import { env } from '../config/env.js';
import { validateSession, isCustomerRenewable, recordScan } from '../lib/sessions.js';
import { signModelUrls } from '../lib/storage.js';
import { publicThumbnailUrl } from '../lib/storage.js';

/** GET /api/view/:code — resolve a code to a viewable product, or an expiry reason. */
export const viewByCode = asyncHandler(async (req, res) => {
  // Match the force-dynamic page: this response must never be cached anywhere.
  res.set('Cache-Control', 'no-store');

  const { code } = req.params;
  const result = await validateSession(code);

  if (!result.valid) {
    return res.json({
      valid: false,
      reason: result.reason,
      // Lets the expired screen decide whether to offer a renew button.
      renewable: result.session ? isCustomerRenewable(result.session) : false,
    });
  }

  const { product, shop, session } = result;

  // Analytics only, non-blocking — recordScan swallows its own errors so a
  // metrics hiccup cannot break the customer's page.
  await recordScan(session._id);

  // Sign AFTER validation succeeded; the signature expires in minutes and the
  // raw internal paths never reach the browser.
  const { modelUrl, iosModelUrl } = signModelUrls(product);
  if (!modelUrl) {
    return res.json({ valid: false, reason: 'missing_target', renewable: false });
  }

  res.json({
    valid: true,
    product: {
      name: product.name,
      dimensions: product.dimensions,
      thumbnailUrl: publicThumbnailUrl(product.thumbnailUrl),
    },
    shop: { name: shop.name, contact: shop.contact },
    modelUrl,
    iosModelUrl,
    shareUrl: `${env.clientUrl}/v/${code}`,
    expiresAt: session.expiresAt,
    renewable: isCustomerRenewable(session),
  });
});
