import type { EmailProviderName } from '../../config/env.schema';
import { ConsoleEmailProvider } from './console.provider';
import type { EmailProvider } from './email.types';
import { ResendEmailProvider } from './resend.provider';
import { SmtpEmailProvider } from './smtp.provider';
import { createNodemailerTransport, type SmtpConnectionConfig } from './smtp.transport';

export * from './email.types';
export { ConsoleEmailProvider } from './console.provider';
export { ResendEmailProvider } from './resend.provider';
export { SmtpEmailProvider } from './smtp.provider';

/**
 * The only place that knows which concrete providers exist.
 * To switch provider later: add a class implementing EmailProvider and a case here.
 */
export function createEmailProvider(options: {
  provider: EmailProviderName;
  resendApiKey?: string;
  smtp?: SmtpConnectionConfig;
}): EmailProvider {
  switch (options.provider) {
    case 'smtp':
      if (!options.smtp) throw new Error('SMTP_HOST, SMTP_USER and SMTP_PASS are required when EMAIL_PROVIDER=smtp.');
      return new SmtpEmailProvider(createNodemailerTransport(options.smtp), [options.smtp.pass]);
    case 'resend':
      if (!options.resendApiKey) throw new Error('RESEND_API_KEY is required when EMAIL_PROVIDER=resend.');
      return new ResendEmailProvider({ apiKey: options.resendApiKey });
    case 'console':
      return new ConsoleEmailProvider();
    default: {
      const unreachable: never = options.provider;
      throw new Error(`Unknown email provider: ${String(unreachable)}`);
    }
  }
}
