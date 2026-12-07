import { logger } from '../../utils/logger';
import { EmailDeliveryError, type EmailMessage, type EmailProvider, type EmailSendResult } from './email.types';

/** The small slice of a Nodemailer transport this provider uses (lets tests substitute a fake). */
export interface SmtpTransport {
  sendMail(options: {
    from: string;
    to: string[];
    replyTo?: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<{ messageId?: string; accepted?: unknown[]; rejected?: unknown[] }>;
  verify(): Promise<unknown>;
}

interface SmtpErrorShape {
  code?: string;
  responseCode?: number;
  response?: string;
  command?: string;
  message?: string;
}

/** Errors that are about the message or credentials themselves: sending the same thing again will fail again. */
const PERMANENT_CODES = new Set(['EAUTH', 'EENVELOPE', 'EMESSAGE']);

/**
 * Sends email over SMTP (Zoho Mail for this project) using a Nodemailer transport.
 * Credentials are held only inside the transport; they never appear in thrown errors or logs.
 */
export class SmtpEmailProvider implements EmailProvider {
  readonly name = 'smtp';

  constructor(
    private readonly transport: SmtpTransport,
    /** Used only to scrub it from error text, in case a server echoes it back. */
    private readonly secretsToRedact: string[] = [],
  ) {}

  async send(message: EmailMessage): Promise<EmailSendResult> {
    let info: Awaited<ReturnType<SmtpTransport['sendMail']>>;
    try {
      info = await this.transport.sendMail({
        from: message.from,
        to: message.to,
        replyTo: message.replyTo,
        subject: message.subject,
        html: message.html,
        text: message.text,
      });
    } catch (err) {
      throw this.toDeliveryError(err);
    }

    const rejected = info.rejected ?? [];
    if (rejected.length > 0) {
      if (info.accepted && info.accepted.length > 0) {
        // Delivered to at least one recipient. Failing the whole send would make a retry email the others twice.
        logger.warn('SMTP server rejected some recipients', { rejected: rejected.length, accepted: info.accepted.length });
      } else {
        throw new EmailDeliveryError('SMTP server rejected every recipient', false);
      }
    }
    return { id: info.messageId };
  }

  async verify(): Promise<void> {
    try {
      await this.transport.verify();
    } catch (err) {
      throw this.toDeliveryError(err);
    }
  }

  private toDeliveryError(err: unknown): EmailDeliveryError {
    const e = (typeof err === 'object' && err !== null ? err : { message: String(err) }) as SmtpErrorShape;
    const reply = typeof e.responseCode === 'number' ? e.responseCode : undefined;

    // An SMTP reply code is authoritative: 4xx is temporary, 5xx is permanent (535 = bad login, 550 = bad mailbox).
    // Without one (connection refused, DNS failure, TLS error, timeout) the problem is usually transient.
    const retryable = reply !== undefined ? reply >= 400 && reply < 500 : !PERMANENT_CODES.has(e.code ?? '');

    const detail = this.redact(e.response ?? e.message ?? 'unknown error').replace(/\s+/g, ' ').trim().slice(0, 300);
    const parts = ['SMTP', e.code, reply !== undefined ? String(reply) : undefined].filter(Boolean).join(' ');
    return new EmailDeliveryError(`${parts}: ${detail}`, retryable, reply);
  }

  private redact(text: string): string {
    return this.secretsToRedact
      .filter((secret) => secret.length >= 4)
      .reduce((out, secret) => out.split(secret).join('[redacted]'), text);
  }
}
