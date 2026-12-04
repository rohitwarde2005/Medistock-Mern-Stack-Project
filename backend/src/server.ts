import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { startBackgroundWorker, stopBackgroundWorker } from './jobs/backgroundWorker.js';

async function bootstrap(): Promise<void> {
  await connectDatabase();
  const app = createApp();

  if (env.enableBackgroundJobs) {
    startBackgroundWorker();
  }

  const server = app.listen(env.port, '0.0.0.0', () => {
    logger.info('medistock_backend_listening', {
      port: env.port,
      nodeEnv: env.nodeEnv,
    });
  });

  const shutdown = async (signal: string) => {
    logger.info('shutdown_initiated', { signal });
    stopBackgroundWorker();
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('fatal_startup_error', {
    error: err instanceof Error ? err.message : 'unknown',
  });
  process.exit(1);
});
