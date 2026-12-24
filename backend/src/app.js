/**
 * Express application: middleware stack and route mounting.
 * Kept separate from server.js so the app can be imported for testing without
 * opening a port.
 *
 * Author: Muhammad Hashir Javed
 */
import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';

import { env } from './config/env.js';
import { notFound, errorHandler } from './middleware/error.js';

import authRoutes from './routes/auth.js';
import shopRoutes from './routes/shop.js';
import productRoutes from './routes/products.js';
import dashboardRoutes from './routes/dashboard.js';
import sessionRoutes from './routes/sessions.js';
import billingRoutes from './routes/billing.js';
import wearableRoutes from './routes/wearables.js';
import bodyScanRoutes from './routes/bodyScan.js';
import viewRoutes from './routes/view.js';
import webhookRoutes from './routes/webhooks.js';
import fileRoutes from './routes/files.js';

export function createApp() {
  const app = express();

  // Behind a proxy (ngrok in dev, a load balancer in prod) so Secure cookies
  // and the client IP are read correctly.
  app.set('trust proxy', 1);

  app.use(morgan(env.isProd ? 'combined' : 'dev'));

  // CORS allowlist. The web frontend origin(s) come from CLIENT_URL
  // (comma-separated for several). The native Capacitor apps make requests
  // from https://localhost (Android) and capacitor://localhost (iOS), so those
  // are always allowed. Requests with no Origin (curl, server-to-server, some
  // native WebViews) are allowed through too.
  const allowedOrigins = new Set([
    ...String(env.clientUrl || '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    'http://localhost',
    'https://localhost',
    'capacitor://localhost',
    'ionic://localhost',
  ]);
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) return callback(null, true);
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'intera-backend' }));

  app.use('/api/auth', authRoutes);
  app.use('/api/shop', shopRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/sessions', sessionRoutes);
  app.use('/api/billing', billingRoutes);
  app.use('/api/wearables', wearableRoutes);
  app.use('/api/body-scan', bodyScanRoutes);
  app.use('/api/view', viewRoutes);
  app.use('/api/webhooks', webhookRoutes);
  app.use('/files', fileRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
