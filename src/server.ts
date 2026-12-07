import { createApp } from './app';
import { connectDatabase, disconnectDatabase, isDatabaseReady } from './config/database';
import { env } from './config/env';
import { createEnquiryService } from './container';
import { logger, serializeError } from './utils/logger';

async function main(): Promise<void> {
  await connectDatabase(env.mongoUri);

  const { service, emailProvider } = createEnquiryService();
  if (emailProvider === 'console') {
    logger.warn('EMAIL_PROVIDER=console: notification emails are printed here, NOT sent.');
  }

  const app = createApp({
    enquiryService: service,
    isDatabaseReady,
    rateLimit: env.rateLimit,
    frontendOrigins: env.frontendOrigins,
    trustProxy: env.trustProxy,
  });

  const server = app.listen(env.port, () => {
    logger.info('Server listening', { port: env.port, environment: env.nodeEnv, emailProvider });
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down', { signal });
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    server.close(() => {
      disconnectDatabase()
        .catch((err) => logger.error('Error closing MongoDB', serializeError(err)))
        .finally(() => process.exit(0));
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => logger.error('Unhandled promise rejection', serializeError(reason, true)));
  process.on('uncaughtException', (err) => {
    logger.error('Uncaught exception', serializeError(err, true));
    shutdown('uncaughtException');
  });
}

main().catch((err) => {
  logger.error('Failed to start server', serializeError(err, true));
  process.exit(1);
});
