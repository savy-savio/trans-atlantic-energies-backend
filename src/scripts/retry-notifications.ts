/**
 * Re-sends notification emails that failed (e.g. Resend was down, or the domain was not yet verified).
 * Enquiries themselves are never lost: they are saved before any email is attempted.
 *
 * Run:  npm run build && npm run notifications:retry     (production)
 *       npm run notifications:retry:dev                  (development)
 * Schedule it (cron, or your host's scheduled jobs) every 10-15 minutes if you want automatic retries.
 */
import { connectDatabase, disconnectDatabase } from '../config/database';
import { env } from '../config/env';
import { createEnquiryService } from '../container';
import { logger, serializeError } from '../utils/logger';

async function run(): Promise<number> {
  await connectDatabase(env.mongoUri);
  try {
    const { service } = createEnquiryService();
    const result = await service.retryPendingNotifications();
    logger.info('Notification retry finished', { ...result });
    return result.failed > 0 ? 2 : 0;
  } finally {
    await disconnectDatabase();
  }
}

run()
  .then((code) => process.exit(code))
  .catch((err) => {
    logger.error('Notification retry crashed', serializeError(err, true));
    process.exit(1);
  });
