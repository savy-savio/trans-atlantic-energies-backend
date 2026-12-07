import assert from 'node:assert/strict';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, it } from 'node:test';
import { EmailDeliveryError, type EmailMessage } from '../src/services/email/email.types';
import { ResendEmailProvider } from '../src/services/email/resend.provider';
import { createEmailProvider } from '../src/services/email';

process.env.LOG_LEVEL = 'silent';

const message: EmailMessage = {
  from: 'Test Co <hello@mail.example.test>',
  to: ['inbox@mail.example.test'],
  replyTo: 'visitor@example.test',
  subject: 'New website enquiry: Hello',
  html: '<p>Hi</p>',
  text: 'Hi',
  idempotencyKey: 'enquiry-123',
};

interface Captured {
  method?: string;
  url?: string;
  headers: IncomingHttpHeaders;
  body: any;
}

describe('ResendEmailProvider (against a local mock of the Resend API)', () => {
  let server: Server | undefined;

  afterEach(() => {
    server?.closeAllConnections();
    server?.close();
    server = undefined;
  });

  async function mock(respond: (captured: Captured) => { status: number; body?: unknown } | 'hang') {
    const captured: Captured = { headers: {}, body: undefined };
    server = createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        captured.method = req.method;
        captured.url = req.url;
        captured.headers = req.headers;
        captured.body = raw ? JSON.parse(raw) : undefined;
        const reply = respond(captured);
        if (reply === 'hang') return;
        res.writeHead(reply.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(reply.body ?? {}));
      });
    });
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    return { captured, baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
  }

  it('posts the message to /emails with auth, idempotency key and reply_to', async () => {
    const { captured, baseUrl } = await mock(() => ({ status: 200, body: { id: 'email_abc' } }));
    const result = await new ResendEmailProvider({ apiKey: 're_test_key', baseUrl }).send(message);

    assert.equal(result.id, 'email_abc');
    assert.equal(captured.method, 'POST');
    assert.equal(captured.url, '/emails');
    assert.equal(captured.headers.authorization, 'Bearer re_test_key');
    assert.equal(captured.headers['idempotency-key'], 'enquiry-123');
    assert.deepEqual(captured.body, {
      from: message.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      reply_to: 'visitor@example.test',
    });
  });

  it('turns a 403 (e.g. unverified domain) into a non-retryable EmailDeliveryError without leaking the key', async () => {
    const { baseUrl } = await mock(() => ({
      status: 403,
      body: { name: 'validation_error', message: 'The mail.example.test domain is not verified.' },
    }));
    await assert.rejects(
      () => new ResendEmailProvider({ apiKey: 're_secret_key', baseUrl }).send(message),
      (err: unknown) => {
        assert.ok(err instanceof EmailDeliveryError);
        assert.equal(err.statusCode, 403);
        assert.equal(err.retryable, false);
        assert.match(err.message, /domain is not verified/);
        assert.ok(!err.message.includes('re_secret_key'));
        return true;
      },
    );
  });

  it('marks 429 and 5xx responses as retryable', async () => {
    for (const status of [429, 500, 503]) {
      const { baseUrl } = await mock(() => ({ status, body: { message: 'try later' } }));
      await assert.rejects(
        () => new ResendEmailProvider({ apiKey: 're_k', baseUrl }).send(message),
        (err: unknown) => err instanceof EmailDeliveryError && err.retryable === true && err.statusCode === status,
      );
      server?.closeAllConnections();
      server?.close();
    }
  });

  it('times out instead of hanging the visitor request', async () => {
    const { baseUrl } = await mock(() => 'hang');
    await assert.rejects(
      () => new ResendEmailProvider({ apiKey: 're_k', baseUrl, timeoutMs: 80 }).send(message),
      (err: unknown) => err instanceof EmailDeliveryError && err.retryable && /did not respond within 80ms/.test(err.message),
    );
  });

  it('reports network failures as retryable delivery errors', async () => {
    await assert.rejects(
      () => new ResendEmailProvider({ apiKey: 're_k', baseUrl: 'http://127.0.0.1:1', timeoutMs: 500 }).send(message),
      (err: unknown) => err instanceof EmailDeliveryError && err.retryable,
    );
  });
});

describe('email provider selection', () => {
  it('createEmailProvider returns the configured provider', () => {
    assert.equal(createEmailProvider({ provider: 'console' }).name, 'console');
    assert.equal(createEmailProvider({ provider: 'resend', resendApiKey: 're_x' }).name, 'resend');
    assert.throws(() => createEmailProvider({ provider: 'resend' }), /RESEND_API_KEY/);
    assert.throws(() => createEmailProvider({ provider: 'smtp' }), /SMTP_/);
  });
});
