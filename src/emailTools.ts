import { env } from './config/env';
import { createEmailProvider, type EmailProvider } from './services/email';
import { EnquiryNotifier } from './services/notification.service';
import { logger } from './utils/logger';

/** Address part of "Name <address>" (or a bare address), lower-cased. */
function addressOf(sender: string): string {
  const match = /<([^>]+)>/.exec(sender);
  return (match?.[1] ?? sender).trim().toLowerCase();
}

/** The configured provider and the notifier built on it. No database needed. */
export function createEmailTools(): { provider: EmailProvider; notifier: EnquiryNotifier } {
  const provider = createEmailProvider({
    provider: env.email.provider,
    resendApiKey: env.email.resendApiKey,
    smtp: env.email.smtp,
  });

  // Zoho refuses mail whose From is not the authenticated mailbox (or one of its configured aliases).
  if (env.email.smtp && addressOf(env.email.from) !== env.email.smtp.user.toLowerCase()) {
    logger.warn('EMAIL_FROM differs from SMTP_USER. Zoho will reject it unless it is an alias of that mailbox.');
  }

  const notifier = new EnquiryNotifier(provider, {
    from: env.email.from,
    to: env.email.to,
    timeZone: env.email.timeZone,
    brand: env.email.brand,
  });
  return { provider, notifier };
}
