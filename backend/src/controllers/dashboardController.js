/**
 * Dashboard analytics — real figures derived from the shop's own data, to
 * replace the frontend's placeholder stat cards.
 * Author: Tayab
 */
import { asyncHandler } from '../lib/http.js';
import { Product } from '../models/Product.js';
import { AccessSession } from '../models/AccessSession.js';
import { ScanEvent } from '../models/ScanEvent.js';

/** GET /api/dashboard — counts + 30-day scan activity for the owner's shop. */
export const getDashboard = asyncHandler(async (req, res) => {
  const shopId = req.shop._id;

  const products = await Product.find({ shop: shopId }).select('_id status').exec();
  const productIds = products.map((p) => p._id);

  const statusCounts = { total: products.length, ready: 0, processing: 0, failed: 0 };
  for (const p of products) statusCounts[p.status] = (statusCounts[p.status] || 0) + 1;

  // Sessions bound to any of this shop's products.
  const sessions = await AccessSession.find({ boundTo: { $in: productIds } })
    .select('_id state expiresAt policyType')
    .exec();
  const now = Date.now();
  const activeSessions = sessions.filter(
    (s) => s.state !== 'cleared' && (!s.expiresAt || new Date(s.expiresAt).getTime() > now),
  ).length;

  // Scan activity over the last 30 days, bucketed per day for a sparkline.
  const sessionIds = sessions.map((s) => s._id);
  const since = new Date(now - 30 * 24 * 60 * 60 * 1000);
  const scans = await ScanEvent.find({ session: { $in: sessionIds }, scannedAt: { $gte: since } })
    .select('scannedAt renewed')
    .exec();

  const days = 30;
  const series = new Array(days).fill(0);
  let renewals = 0;
  for (const scan of scans) {
    if (scan.renewed) renewals += 1;
    const dayIndex = Math.floor((new Date(scan.scannedAt).getTime() - since.getTime()) / (24 * 60 * 60 * 1000));
    if (dayIndex >= 0 && dayIndex < days) series[dayIndex] += 1;
  }

  res.json({
    shop: req.shop.toJSON(),
    stats: {
      products: statusCounts,
      unlocks: scans.length, // total code scans in the window (Room Lens: "catalog unlocks")
      renewals,
      activeSessions,
      totalSessions: sessions.length,
    },
    scanSeries: series,
  });
});
