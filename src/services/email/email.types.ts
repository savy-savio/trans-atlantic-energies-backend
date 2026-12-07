/**
 * Provider-neutral email contract. The rest of the application only knows these types, so the
 * email provider (Zoho SMTP today) can be replaced by writing one new class that implements
 * EmailProvider and selecting it in ./index.ts. Nothing in the enquiry code has to change.
 */
export interface EmailMessage {
  /** Sender, e.g. "Company Name <info@your-domain.com>". */
  from: string;
  to: string[];
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  /** Lets an HTTP provider ignore a duplicate send of the same logical email (Resend uses it). */
  idempotencyKey?: string;
}

export interface EmailSendResult {
  /** Provider's message id, when it returns one. */
  id?: string;
}

export interface EmailProvider {
  readonly name: string;
  /** Resolves when the provider accepted the message; throws EmailDeliveryError otherwise. */
  send(message: EmailMessage): Promise<EmailSendResult>;
  /** Optional connectivity/credentials check (used by `npm run email:test`). Sends nothing. */
  verify?(): Promise<void>;
}

export class EmailDeliveryError extends Error {
  constructor(
    message: string,
    /** True when trying again later could succeed (timeouts, 4xx SMTP replies, 5xx HTTP). */
    public readonly retryable: boolean,
    public readonly statusCode?: number,
  ) {
    super(message);
    this.name = 'EmailDeliveryError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
