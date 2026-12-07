import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EmailDeliveryError, type EmailMessage } from '../src/services/email/email.types';
import { SmtpEmailProvider, type SmtpTransport } from '../src/services/email/smtp.provider';
import { EnquiryNotifier } from '../src/services/notification.service';
import type { EnquiryRecord } from '../src/models/enquiry.types';

process.env.LOG_LEVEL = 'silent';

const PASSWORD = 'zoho-app-password-123';

const message: EmailMessage = {
  from: 'Test Co <hello@mail.example.test>',
  to: ['inbox@mail.example.test'],
  replyTo: 'visitor@example.test',
  subject: 'New website enquiry: Hello',
  html: '<p>Hi</p>',
  text: 'Hi',
};

/** Builds an error shaped like the ones Nodemailer throws. */
function smtpError(fields: { message: string; code?: string; responseCode?: number; response?: string }) {
  return Object.assign(new Error(fields.message), fields);
}

function transportThatThrows(err: unknown): SmtpTransport {
  return { sendMail: async () => { throw err; }, verify: async () => { throw err; } };
}

describe('SmtpEmailProvider', () => {
  it('passes sender, recipients, Reply-To, subject and bodies to the transport', async () => {
    let seen: Parameters<SmtpTransport['sendMail']>[0] | undefined;
    const provider = new SmtpEmailProvider({
      sendMail: async (options) => ((seen = options), { messageId: '<abc@mail.example.test>', accepted: ['inbox@mail.example.test'], rejected: [] }),
      verify: async () => true,
    });
    const result = await provider.send(message);
    assert.equal(result.id, '<abc@mail.example.test>');
    assert.deepEqual(seen, {
      from: message.from,
      to: message.to,
      replyTo: 'visitor@example.test',
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
  });

  it('treats a bad login (535) as permanent and never leaks the password', async () => {
    const provider = new SmtpEmailProvider(
      transportThatThrows(
        smtpError({
          message: `Invalid login: 535 Authentication Failed for ${PASSWORD}`,
          code: 'EAUTH',
          responseCode: 535,
          response: `535 Authentication Failed for ${PASSWORD}`,
        }),
      ),
      [PASSWORD],
    );
    await assert.rejects(
      () => provider.send(message),
      (err: unknown) => {
        assert.ok(err instanceof EmailDeliveryError);
        assert.equal(err.retryable, false);
        assert.equal(err.statusCode, 535);
        assert.match(err.message, /EAUTH 535/);
        assert.ok(!err.message.includes(PASSWORD), 'password must be redacted');
        return true;
      },
    );
  });

  it('treats connection problems and timeouts as retryable', async () => {
    for (const code of ['ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'EDNS']) {
      const provider = new SmtpEmailProvider(transportThatThrows(smtpError({ message: `${code} happened`, code })));
      await assert.rejects(
        () => provider.send(message),
        (err: unknown) => err instanceof EmailDeliveryError && err.retryable === true && err.message.includes(code),
        code,
      );
    }
  });

  it('treats 4xx replies as temporary and 5xx replies as permanent', async () => {
    const temporary = new SmtpEmailProvider(
      transportThatThrows(smtpError({ message: 'Try later', code: 'EENVELOPE', responseCode: 421, response: '421 Service not available' })),
    );
    await assert.rejects(() => temporary.send(message), (e: unknown) => e instanceof EmailDeliveryError && e.retryable);

    const permanent = new SmtpEmailProvider(
      transportThatThrows(smtpError({ message: 'No such user', code: 'EENVELOPE', responseCode: 550, response: '550 Mailbox not found' })),
    );
    await assert.rejects(() => permanent.send(message), (e: unknown) => e instanceof EmailDeliveryError && !e.retryable && e.statusCode === 550);
  });

  it('survives non-Error throwables', async () => {
    const provider = new SmtpEmailProvider(transportThatThrows('boom'));
    await assert.rejects(() => provider.send(message), /SMTP: boom/);
  });

  it('fails when every recipient is rejected, but succeeds when at least one accepted', async () => {
    const none = new SmtpEmailProvider({ sendMail: async () => ({ accepted: [], rejected: ['inbox@mail.example.test'] }), verify: async () => true });
    await assert.rejects(() => none.send(message), (e: unknown) => e instanceof EmailDeliveryError && !e.retryable);

    const some = new SmtpEmailProvider({ sendMail: async () => ({ messageId: 'x', accepted: ['a@x.test'], rejected: ['b@x.test'] }), verify: async () => true });
    assert.equal((await some.send({ ...message, to: ['a@x.test', 'b@x.test'] })).id, 'x');
  });

  it('verify() resolves when the connection and login work, and rejects with a safe error when they do not', async () => {
    await new SmtpEmailProvider({ sendMail: async () => ({}), verify: async () => true }).verify();
    await assert.rejects(
      () =>
        new SmtpEmailProvider(transportThatThrows(smtpError({ message: 'Invalid login', code: 'EAUTH', responseCode: 535, response: `535 ${PASSWORD}` })), [PASSWORD]).verify(),
      (err: unknown) => err instanceof EmailDeliveryError && !err.message.includes(PASSWORD),
    );
  });
});

describe('EnquiryNotifier', () => {
  const enquiry: EnquiryRecord = {
    id: 'abc123',
    fullName: 'Ada Okafor',
    email: 'ada@example.test',
    subject: 'Hello there',
    message: 'A message that is long enough.',
    status: 'NEW',
    notification: { status: 'PENDING', attempts: 0 },
    confirmation: { status: 'PENDING', attempts: 0 },
    createdAt: new Date('2026-12-05T17:20:00Z'),
    updatedAt: new Date('2026-12-05T17:20:00Z'),
  };

  function setup() {
    const sent: EmailMessage[] = [];
    const notifier = new EnquiryNotifier(
      { name: 'fake', send: async (m) => (sent.push(m), {}) },
      {
        from: 'Trans-Atlantic Energies Ltd <sender@mail.example.test>',
        to: ['a@mail.example.test', 'b@mail.example.test'],
        timeZone: 'Africa/Lagos',
        brand: { companyName: 'Trans-Atlantic Energies Ltd' },
      },
    );
    return { sent, notifier };
  }

  it('company email: configured sender and recipients, visitor as Reply-To', async () => {
    const { sent, notifier } = setup();
    await notifier.notify(enquiry);
    assert.equal(sent.length, 1);
    assert.equal(sent[0]?.from, 'Trans-Atlantic Energies Ltd <sender@mail.example.test>');
    assert.deepEqual(sent[0]?.to, ['a@mail.example.test', 'b@mail.example.test']);
    assert.equal(sent[0]?.replyTo, 'ada@example.test');
    assert.match(sent[0]?.subject ?? '', /^New website enquiry: Hello there$/);
  });

  it('visitor email: sent to the visitor from the corporate sender, not to the company', async () => {
    const { sent, notifier } = setup();
    await notifier.sendConfirmation(enquiry);
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0]?.to, ['ada@example.test']);
    assert.equal(sent[0]?.from, 'Trans-Atlantic Energies Ltd <sender@mail.example.test>');
    assert.equal(sent[0]?.replyTo, undefined);
    assert.ok(sent[0]?.html.includes('Dear Ada Okafor'));
  });
});
