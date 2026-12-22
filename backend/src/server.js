/**
 * Entry point: connect to MongoDB, then start listening.
 * Author: Muhammad Hashir Javed
 */
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';

async function main() {
  await connectDB();
  const app = createApp();

  const server = app.listen(env.port, () => {
    console.log(`[server] Intera backend listening on ${env.publicUrl} (port ${env.port})`);
    console.log(`[server] CORS origin: ${env.clientUrl}`);
  });

  const shutdown = (signal) => {
    console.log(`\n[server] ${signal} received, shutting down`);
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[server] failed to start:', err);
  process.exit(1);
});
