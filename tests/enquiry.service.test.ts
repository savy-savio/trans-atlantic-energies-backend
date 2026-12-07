import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { EmailKind, EnquiryRecord, NewEnquiry } from '../src/models/enquiry.types';
import {
  EnquiryService,
  MAX_NOTIFICATION_ATTEMPTS,
  type CreateResult,
  type EnquiryNotificationSender,
  type EnquiryRepository,
  type NotificationAttemptResult,
} from '../src/services/enquiry.service';

process.env.LOG_LEVEL = 'silent';

const submission: NewEnquiry = {
  fullName: 'Ada Okafor',
  email: 'ada@example.test',
  subject: 'Product enquiry',
  message: 'We need a quotation please.',
};

class FakeRepository implements EnquiryRepository {
  records: EnquiryRecord[] = [];
  private keys = new Map<string, EnquiryRecord>();
  failCreate = false;
  failRecord = false;
  private seq = 0;

  async create(data: NewEnquiry, dedupeKey: string): Promise<CreateResult> {
    if (this.failCreate) throw new Error('database down');
    const existing = this.keys.get(dedupeKey);
    if (existing) return { record: existing, created: false };
    const now = new Date();
    const record: EnquiryRecord = {
      ...data,
      id: `id-${++this.seq}`,
      status: 'NEW',
      notification: { status: 'PENDING', attempts: 0 },
      confirmation: { status: 'PENDING', attempts: 0 },
      createdAt: now,
      updatedAt: now,
    };
    this.records.push(record);
    this.keys.set(dedupeKey, record);
    return { record: structuredClone(record), created: true };
  }

  async recordNotificationAttempt(id: string, kind: EmailKind, result: NotificationAttemptResult): Promise<void> {
    if (this.failRecord) throw new Error('write failed');
    const record = this.records.find((r) => r.id === id);
    assert.ok(record);
    const state = kind === 'company' ? record.notification : record.confirmation;
    state.attempts += 1;
    state.status = result.ok ? 'SENT' : 'FAILED';
    state.lastError = result.ok ? undefined : result.error;
  }

  async findNotificationsToRetry(o: { maxAttempts: number; limit: number; pendingBefore: Date }): Promise<EnquiryRecord[]> {
    const due = (s: EnquiryRecord['notification'], r: EnquiryRecord) =>
      s.attempts < o.maxAttempts && (s.status === 'FAILED' || (s.status === 'PENDING' && r.createdAt < o.pendingBefore));
    return this.records.filter((r) => due(r.notification, r) || due(r.confirmation, r)).slice(0, o.limit).map((r) => structuredClone(r));
  }
}

describe('EnquiryService', () => {
  let repo: FakeRepository;
  let sent: { kind: EmailKind; id: string }[];
  let failCompany: boolean;
  let failVisitor: boolean;
  let notifier: EnquiryNotificationSender;

  beforeEach(() => {
    repo = new FakeRepository();
    sent = [];
    failCompany = false;
    failVisitor = false;
    notifier = {
      notify: async (e) => {
        if (failCompany) throw new Error('SMTP ETIMEDOUT: Connection timeout');
        sent.push({ kind: 'company', id: e.id });
      },
      sendConfirmation: async (e) => {
        if (failVisitor) throw new Error('SMTP EENVELOPE 550: mailbox unavailable');
        sent.push({ kind: 'visitor', id: e.id });
      },
    };
  });

  it('saves the enquiry, emails the company and confirms to the visitor', async () => {
    const result = await new EnquiryService(repo, notifier).submit(submission);
    assert.equal(result.notificationStatus, 'SENT');
    assert.equal(result.confirmationStatus, 'SENT');
    assert.equal(result.duplicate, false);
    assert.equal(repo.records.length, 1);
    assert.deepEqual(sent.map((s) => s.kind).sort(), ['company', 'visitor']);
    assert.equal(repo.records[0]?.notification.status, 'SENT');
    assert.equal(repo.records[0]?.confirmation.status, 'SENT');
  });

  it('keeps the enquiry and still succeeds when the company email fails; the visitor is still confirmed', async () => {
    failCompany = true;
    const result = await new EnquiryService(repo, notifier).submit(submission);
    assert.equal(result.notificationStatus, 'FAILED');
    assert.equal(result.confirmationStatus, 'SENT');
    assert.equal(repo.records.length, 1, 'enquiry must not be lost');
    assert.match(repo.records[0]?.notification.lastError ?? '', /ETIMEDOUT/);
  });

  it('keeps the enquiry when the visitor confirmation fails (e.g. mistyped mailbox)', async () => {
    failVisitor = true;
    const result = await new EnquiryService(repo, notifier).submit(submission);
    assert.equal(result.notificationStatus, 'SENT');
    assert.equal(result.confirmationStatus, 'FAILED');
    assert.equal(repo.records.length, 1);
  });

  it('keeps the enquiry when every email fails (SMTP completely down)', async () => {
    failCompany = failVisitor = true;
    const result = await new EnquiryService(repo, notifier).submit(submission);
    assert.deepEqual([result.notificationStatus, result.confirmationStatus], ['FAILED', 'FAILED']);
    assert.equal(repo.records.length, 1);
  });

  it('fails the request, and sends no email, when the enquiry cannot be saved', async () => {
    repo.failCreate = true;
    await assert.rejects(() => new EnquiryService(repo, notifier).submit(submission), /database down/);
    assert.equal(sent.length, 0);
  });

  it('still succeeds if recording the email outcome fails', async () => {
    repo.failRecord = true;
    const result = await new EnquiryService(repo, notifier).submit(submission);
    assert.equal(result.notificationStatus, 'SENT');
    assert.equal(repo.records.length, 1);
  });

  describe('duplicate protection', () => {
    it('a repeated identical submission saves nothing and sends no emails', async () => {
      const service = new EnquiryService(repo, notifier);
      const first = await service.submit(submission);
      const second = await service.submit({ ...submission, fullName: 'Ada O.', phone: '08000000000' });
      assert.equal(second.duplicate, true);
      assert.equal(second.id, first.id);
      assert.equal(repo.records.length, 1);
      assert.equal(sent.length, 2, 'one company email and one confirmation in total');
    });

    it('treats the same content as new again after the time window', async () => {
      let now = new Date('2026-12-05T10:00:00Z');
      const service = new EnquiryService(repo, notifier, () => now);
      await service.submit(submission);
      now = new Date('2026-12-05T10:30:00Z');
      const later = await service.submit(submission);
      assert.equal(later.duplicate, false);
      assert.equal(repo.records.length, 2);
    });

    it('different messages are different enquiries', async () => {
      const service = new EnquiryService(repo, notifier);
      await service.submit(submission);
      await service.submit({ ...submission, message: 'A completely different question.' });
      assert.equal(repo.records.length, 2);
    });

    it('an Idempotency-Key makes retries identical even when the content differs', async () => {
      const service = new EnquiryService(repo, notifier);
      const a = await service.submit(submission, { idempotencyKey: 'form-123' });
      const b = await service.submit({ ...submission, message: 'Edited after the first attempt.' }, { idempotencyKey: 'form-123' });
      const c = await service.submit(submission, { idempotencyKey: 'form-456' });
      assert.equal(b.duplicate, true);
      assert.equal(b.id, a.id);
      assert.equal(c.duplicate, false);
      assert.equal(repo.records.length, 2);
    });
  });

  describe('retrying failed emails', () => {
    it('re-sends only the email that failed, never one that was already sent', async () => {
      failCompany = true;
      const service = new EnquiryService(repo, notifier);
      await service.submit(submission);
      sent.length = 0;

      failCompany = false;
      const retry = await service.retryPendingNotifications();
      assert.deepEqual(retry, { attempted: 1, sent: 1, failed: 0 });
      assert.deepEqual(sent.map((s) => s.kind), ['company'], 'the visitor must not get a second confirmation');
      assert.equal(repo.records[0]?.notification.status, 'SENT');

      assert.deepEqual(await service.retryPendingNotifications(), { attempted: 0, sent: 0, failed: 0 });
    });

    it('gives up after the maximum number of attempts', async () => {
      failCompany = true;
      const service = new EnquiryService(repo, notifier);
      await service.submit(submission);
      for (let i = 0; i < MAX_NOTIFICATION_ATTEMPTS + 2; i++) await service.retryPendingNotifications();
      assert.equal(repo.records[0]?.notification.attempts, MAX_NOTIFICATION_ATTEMPTS);
    });

    it('retries emails stuck in PENDING (process stopped before sending) once they are stale', async () => {
      const now = new Date('2026-12-05T12:00:00Z');
      const service = new EnquiryService(repo, notifier, () => now);
      await repo.create(submission, 'k1');
      const stored = repo.records[0];
      assert.ok(stored);
      stored.createdAt = new Date('2026-12-05T11:00:00Z');
      assert.deepEqual(await service.retryPendingNotifications(), { attempted: 2, sent: 2, failed: 0 });
    });

    it('leaves recent PENDING enquiries alone', async () => {
      await repo.create(submission, 'k1'); // created "now"
      assert.deepEqual(await new EnquiryService(repo, notifier).retryPendingNotifications(), { attempted: 0, sent: 0, failed: 0 });
    });

    it('never emails legacy enquiries that have no confirmation state (SKIPPED)', async () => {
      const service = new EnquiryService(repo, notifier);
      await service.submit(submission);
      const stored = repo.records[0];
      assert.ok(stored);
      stored.confirmation = { status: 'SKIPPED', attempts: 0 };
      stored.notification = { status: 'FAILED', attempts: 1 };
      sent.length = 0;
      await service.retryPendingNotifications();
      assert.deepEqual(sent.map((s) => s.kind), ['company']);
    });
  });
});
