/**
 * Environment access, validated once at startup.
 *
 * Mirrors Room Lens's lib/env.ts split by trust boundary, adapted to a plain
 * Node/Express process: there is no build-time inlining here, so every value is
 * read from process.env, but the same discipline applies — a missing required
 * secret fails loudly at boot rather than silently at the first request.
 *
 * Author: Muhammad Hashir Javed
 */
import dotenv from 'dotenv';

dotenv.config();

function required(value, name) {
  if (!value) {
    throw new Error(
      `Missing environment variable ${name}. Copy backend/.env.example to backend/.env and fill it in.`,
    );
  }
  return value;
}

function optional(value, fallback) {
  return value == null || value === '' ? fallback : value;
}

export const env = {
  port: Number(optional(process.env.PORT, '4000')),
  nodeEnv: optional(process.env.NODE_ENV, 'development'),
  isProd: optional(process.env.NODE_ENV, 'development') === 'production',

  /** Absolute origin of this backend, used to build shareable links and QR codes. */
  publicUrl: optional(process.env.PUBLIC_URL, 'http://localhost:4000'),
  /** Frontend origin, for CORS and cross-site cookies. */
  clientUrl: optional(process.env.CLIENT_URL, 'http://localhost:5173'),

  mongoUri: required(process.env.MONGODB_URI, 'MONGODB_URI'),

  jwtSecret: required(process.env.JWT_SECRET, 'JWT_SECRET'),
  jwtExpiresIn: optional(process.env.JWT_EXPIRES_IN, '7d'),
  /** Signs short-lived model download tokens for gated AR viewers. */
  modelUrlSecret: required(process.env.MODEL_URL_SECRET, 'MODEL_URL_SECRET'),

  storageDriver: optional(process.env.STORAGE_DRIVER, 'local'),
  storageDir: optional(process.env.STORAGE_DIR, './uploads'),
};

/**
 * Reconstruction provider config, read lazily (Phase 4). Not validated at boot
 * so the app runs without reconstruction keys during earlier phases.
 */
export function reconstructionEnv() {
  return {
    provider: optional(process.env.RECONSTRUCTION_PROVIDER, 'kiri'),
    kiriApiKey: process.env.KIRI_API_KEY,
    kiriApiBase: optional(process.env.KIRI_API_BASE, 'https://api.kiri-engine.app'),
    meshyApiKey: process.env.MESHY_API_KEY,
    meshyApiBase: optional(process.env.MESHY_API_BASE, 'https://api.meshy.ai'),
    webhookSecret: process.env.RECONSTRUCTION_WEBHOOK_SECRET,
  };
}

/** Billing provider config, read lazily (Phase 5). */
export function billingEnv() {
  return {
    provider: optional(process.env.BILLING_PROVIDER, 'manual'),
    safepayApiKey: process.env.SAFEPAY_API_KEY,
    safepaySecretKey: process.env.SAFEPAY_SECRET_KEY,
    safepayApiBase: optional(process.env.SAFEPAY_API_BASE, 'https://sandbox.api.getsafepay.com'),
    safepayAmountUnit: optional(process.env.SAFEPAY_AMOUNT_UNIT, 'minor'),
    safepayWebhookSecret: process.env.SAFEPAY_WEBHOOK_SECRET,
  };
}

/** Body-scan microservice config, read lazily (Phase 6). */
export function bodyScanEnv() {
  return {
    url: process.env.BODY_SCAN_URL,
    secret: process.env.BODY_SCAN_SECRET,
    enabled: Boolean(process.env.BODY_SCAN_URL),
  };
}
