import { env } from './config/env.js';
import { prisma } from './config/db.js';
import app from './app.js';

const server = app.listen(env.PORT, () => {
  console.log(`FlowDesk server listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`\nReceived ${signal}. Starting graceful shutdown...`);

  const forceExitTimer = setTimeout(() => {
    console.error('Graceful shutdown timed out. Forcing exit.');
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  server.close(async (closeErr) => {
    if (closeErr) {
      console.error('Error closing HTTP server:', closeErr);
      process.exit(1);
    }

    try {
      await prisma.$disconnect();
      console.log('Database connection closed. Exiting cleanly.');
      process.exit(0);
    } catch (dbErr) {
      console.error('Error disconnecting Prisma:', dbErr);
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
