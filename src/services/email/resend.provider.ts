import { EmailDeliveryError, type EmailMessage, type EmailProvider, type EmailSendResult } from './email.types';

export interface ResendProviderOptions {
  apiKey: string;
  /** Override only in tests. */
  baseUrl?: string;
  timeoutMs?: number;
  /** Override only in tests. */
  fetchImpl?: typeof fetch;
}

interface ResendResponseBody {
  id?: string;
  name?: string;
  message?: string;
}

/**
 * Sends email through Resend's HTTP API (POST /emails).
 * Uses Node's built-in fetch, so there is no extra dependency to install or keep updated.
 * Docs: https://resend.com/docs/api-reference/emails/send-email
 */
export class ResendEmailProvider implements EmailProvider {
  readonly name = 'resend';

  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ResendProviderOptions) {
    if (!options.apiKey) throw new Error('ResendEmailProvider requires an API key.');
    this.apiKey = options.apiKey;
    this.baseUrl = (options.baseUrl ?? 'https://api.resend.com').replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
    };
    if (message.idempotencyKey) headers['Idempotency-Key'] = message.idempotencyKey;

    const body = {
      from: message.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      ...(message.replyTo ? { reply_to: message.replyTo } : {}),
    };

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/emails`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      const timedOut = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      throw new EmailDeliveryError(
        timedOut
          ? `Resend did not respond within ${this.timeoutMs}ms`
          : `Could not reach Resend: ${err instanceof Error ? err.message : String(err)}`,
        true,
      );
    }

    const payload = (await response.json().catch(() => null)) as ResendResponseBody | null;

    if (!response.ok) {
      const detail = payload?.message ?? 'no details provided';
      const kind = payload?.name ? `, ${payload.name}` : '';
      // 429 and 5xx are worth retrying; 4xx (bad key, unverified domain, invalid address) are not.
      const retryable = response.status === 429 || response.status >= 500;
      throw new EmailDeliveryError(
        `Resend rejected the email (HTTP ${response.status}${kind}): ${detail}`,
        retryable,
        response.status,
      );
    }

    return { id: payload?.id };
  }
}
