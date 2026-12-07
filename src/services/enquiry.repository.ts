import { EnquiryModel, type EnquiryLean } from '../models/enquiry.model';
import type { EmailKind, EnquiryNotification, EnquiryRecord, NewEnquiry } from '../models/enquiry.types';
import type { CreateResult, EnquiryRepository, NotificationAttemptResult } from './enquiry.service';

function toDelivery(value: EnquiryNotification | undefined, fallback: EnquiryNotification): EnquiryNotification {
  if (!value) return fallback;
  return {
    status: value.status ?? 'PENDING',
    attempts: value.attempts ?? 0,
    lastAttemptAt: value.lastAttemptAt,
    sentAt: value.sentAt,
    lastError: value.lastError,
  };
}

function toRecord(doc: EnquiryLean): EnquiryRecord {
  return {
    id: doc._id.toString(),
    fullName: doc.fullName,
    email: doc.email,
    phone: doc.phone ?? undefined,
    companyName: doc.companyName ?? undefined,
    subject: doc.subject,
    message: doc.message,
    status: doc.status,
    notification: toDelivery(doc.notification, { status: 'PENDING', attempts: 0 }),
    // Enquiries stored before confirmation emails existed must never be emailed retroactively.
    confirmation: toDelivery(doc.confirmation, { status: 'SKIPPED', attempts: 0 }),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 11000;
}

const FIELD: Record<EmailKind, 'notification' | 'confirmation'> = {
  company: 'notification',
  visitor: 'confirmation',
};

/** All MongoDB access for enquiries lives here. */
export class MongoEnquiryRepository implements EnquiryRepository {
  async create(data: NewEnquiry, dedupeKey: string): Promise<CreateResult> {
    try {
      const created = await EnquiryModel.create({ ...data, dedupeKey });
      return { record: toRecord(created.toObject() as EnquiryLean), created: true };
    } catch (err) {
      // The unique index on dedupeKey is what makes this safe even for two simultaneous requests.
      if (isDuplicateKeyError(err)) {
        const existing = await EnquiryModel.findOne({ dedupeKey }).lean<EnquiryLean | null>();
        if (existing) return { record: toRecord(existing), created: false };
      }
      throw err;
    }
  }

  async recordNotificationAttempt(id: string, kind: EmailKind, result: NotificationAttemptResult): Promise<void> {
    const field = FIELD[kind];
    const now = new Date();
    if (result.ok) {
      await EnquiryModel.updateOne(
        { _id: id },
        {
          $set: { [`${field}.status`]: 'SENT', [`${field}.sentAt`]: now, [`${field}.lastAttemptAt`]: now },
          $unset: { [`${field}.lastError`]: '' },
          $inc: { [`${field}.attempts`]: 1 },
        },
      );
    } else {
      await EnquiryModel.updateOne(
        { _id: id },
        {
          $set: {
            [`${field}.status`]: 'FAILED',
            [`${field}.lastAttemptAt`]: now,
            [`${field}.lastError`]: result.error.slice(0, 500),
          },
          $inc: { [`${field}.attempts`]: 1 },
        },
      );
    }
  }

  async findNotificationsToRetry(options: {
    maxAttempts: number;
    limit: number;
    pendingBefore: Date;
  }): Promise<EnquiryRecord[]> {
    const retryable = (field: 'notification' | 'confirmation') => [
      { [`${field}.status`]: 'FAILED', [`${field}.attempts`]: { $lt: options.maxAttempts } },
      {
        [`${field}.status`]: 'PENDING',
        [`${field}.attempts`]: { $lt: options.maxAttempts },
        createdAt: { $lt: options.pendingBefore },
      },
    ];
    const docs = await EnquiryModel.find({ $or: [...retryable('notification'), ...retryable('confirmation')] })
      .sort({ createdAt: 1 })
      .limit(options.limit)
      .lean<EnquiryLean[]>();
    return docs.map(toRecord);
  }
}
