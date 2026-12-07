import { logger } from '../../utils/logger';
import type { EmailMessage, EmailProvider, EmailSendResult } from './email.types';

/**
 * Development provider: prints the email in the terminal instead of sending it.
 * Lets the whole enquiry flow be tested with no Resend account and no verified domain.
 */
export class ConsoleEmailProvider implements EmailProvider {
  readonly name = 'console';

  async send(message: EmailMessage): Promise<EmailSendResult> {
    logger.info('Email NOT sent (EMAIL_PROVIDER=console); printing it instead', {
      from: message.from,
      to: message.to,
      replyTo: message.replyTo,
      subject: message.subject,
    });
    const rule = '─'.repeat(60);
    console.log(`\n${rule}\n${message.text}\n${rule}\n`);
    return { id: `console-${Date.now()}` };
  }
}
