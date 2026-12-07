import { createHash } from 'node:crypto';
import type {
  EmailKind,
  EnquiryNotification,
  EnquiryRecord,
  NewEnquiry,
  NotificationStatus,
} from '../models/enquiry.types';
import { errorMessage, logger, serializeError } from '../utils/logger';

export type NotificationAttemptResult = { ok: true } | { ok: false; error: string };

export interface CreateResult {
  record: EnquiryRecord;
  /** false when an enquiry with the same dedupeKey already existed (a retried request). */
  created: boolean;
}

/** Persistence port. Implemented by MongoEnquiryRepository; tests use an in-memory fake. */
export interface EnquiryRepository {
  create(data: NewEnquiry, dedupeKey: string): Promise<CreateResult>;
  recordNotificationAttempt(id: string, kind: EmailKind, result: NotificationAttemptResult): Promise<void>;
  findNotificationsToRetry(options: { maxAttempts: number; limit: number; pendingBefore: Date }): Promise<EnquiryRecord[]>;
}

/** Email port. Implemented by EnquiryNotifier. */
export interface EnquiryNotificationSender {
  /** Email to the company mailbox. */
  notify(enquiry: EnquiryRecord): Promise<unknown>;
  /** Confirmation email to the visitor. */
  sendConfirmation(enquiry: EnquiryRecord): Promise<unknown>;
}

export interface SubmitResult {
  id: string;
  createdAt: Date;
  /** Delivery state of the email to the company. */
  notificationStatus: NotificationStatus;
  /** Delivery state of the confirmation email to the visitor. */
  confirmationStatus: NotificationStatus;
  /** True when this was a repeat of an earlier submission: nothing was saved or sent again. */
  duplicate: boolean;
}

export interface RetryResult {
  /** Emails attempted (an enquiry can contribute up to two). */
  attempted: number;
  sent: number;
  failed: number;
}

export const MAX_NOTIFICATION_ATTEMPTS = 5;
/** An email still PENDING after this long means the process stopped between saving and sending. */
const STALE_PENDING_MS = 10 * 60_000;
/** Identical submissions inside the same window are treated as one. */
export const DEDUPE_WINDOW_MS = 10 * 60_000;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/**
 * Same key => same enquiry. A client-supplied Idempotency-Key wins; otherwise the key is derived from
 * the content (email + subject + message) and a 10-minute time bucket, so a double click, a browser
 * retry or a proxy replay can never create a second enquiry or send a second round of emails.
 */
export function buildDedupeKey(data: NewEnquiry, now: Date, idempotencyKey?: string): string {
  if (idempotencyKey) return `idem:${sha256(idempotencyKey)}`;
  const bucket = Math.floor(now.getTime() / DEDUPE_WINDOW_MS);
  return `content:${bucket}:${sha256([data.email, data.subject, data.message].join('\u0000'))}`;
}

export class EnquiryService {
  constructor(
    private readonly repository: EnquiryRepository,
    private readonly notifier: EnquiryNotificationSender,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * 1. Save the enquiry (if this fails the visitor gets an error, because nothing was kept).
   *    A repeat of an earlier submission returns the original enquiry and sends nothing.
   * 2. Email the company and the visitor. Each email is independent: if one fails the enquiry is
   *    already safe, the failure is logged and recorded, and retryPendingNotifications() re-sends
   *    only the email that failed.
   */
  async submit(data: NewEnquiry, options: { idempotencyKey?: string } = {}): Promise<SubmitResult> {
    const dedupeKey = buildDedupeKey(data, this.now(), options.idempotencyKey);
    const { record, created } = await this.repository.create(data, dedupeKey);

    if (!created) {
      logger.info('Repeated submission ignored; no new emails sent', { enquiryId: record.id });
      return {
        id: record.id,
        createdAt: record.createdAt,
        notificationStatus: record.notification.status,
        confirmationStatus: record.confirmation.status,
        duplicate: true,
      };
    }

    const [companySent, visitorSent] = await Promise.all([
      this.attempt(record, 'company'),
      this.attempt(record, 'visitor'),
    ]);
    return {
      id: record.id,
      createdAt: record.createdAt,
      notificationStatus: companySent ? 'SENT' : 'FAILED',
      confirmationStatus: visitorSent ? 'SENT' : 'FAILED',
      duplicate: false,
    };
  }

  /** Re-sends emails that failed (or were never attempted). Run by `npm run notifications:retry`. */
  async retryPendingNotifications(limit = 50): Promise<RetryResult> {
    const pendingBefore = new Date(this.now().getTime() - STALE_PENDING_MS);
    const candidates = await this.repository.findNotificationsToRetry({
      maxAttempts: MAX_NOTIFICATION_ATTEMPTS,
      limit,
      pendingBefore,
    });

    const result: RetryResult = { attempted: 0, sent: 0, failed: 0 };
    for (const enquiry of candidates) {
      for (const kind of ['company', 'visitor'] as const) {
        const state = kind === 'company' ? enquiry.notification : enquiry.confirmation;
        if (!needsRetry(state, enquiry.createdAt, pendingBefore)) continue; // never re-sends an email that was SENT
        result.attempted += 1;
        if (await this.attempt(enquiry, kind)) result.sent += 1;
        else result.failed += 1;
      }
    }
    return result;
  }

  private async attempt(enquiry: EnquiryRecord, kind: EmailKind): Promise<boolean> {
    try {
      if (kind === 'company') await this.notifier.notify(enquiry);
      else await this.notifier.sendConfirmation(enquiry);
    } catch (err) {
      logger.error('Email failed. The enquiry is saved and the email will be retried.', {
        enquiryId: enquiry.id,
        email: kind,
        ...serializeError(err),
      });
      await this.record(enquiry.id, kind, { ok: false, error: errorMessage(err) });
      return false;
    }
    await this.record(enquiry.id, kind, { ok: true });
    return true;
  }

  /** Bookkeeping must never turn a saved enquiry into an error response. */
  private async record(id: string, kind: EmailKind, result: NotificationAttemptResult): Promise<void> {
    try {
      await this.repository.recordNotificationAttempt(id, kind, result);
    } catch (err) {
      logger.error('Could not record email outcome', { enquiryId: id, email: kind, ...serializeError(err) });
    }
  }
}

function needsRetry(state: EnquiryNotification, createdAt: Date, pendingBefore: Date): boolean {
  if (state.attempts >= MAX_NOTIFICATION_ATTEMPTS) return false;
  if (state.status === 'FAILED') return true;
  return state.status === 'PENDING' && createdAt < pendingBefore;
}
