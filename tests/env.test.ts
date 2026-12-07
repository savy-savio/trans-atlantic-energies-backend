import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseEnv } from '../src/config/env.schema';

const base = {
  MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
  FRONTEND_URL: 'http://localhost:5173',
  EMAIL_FROM: 'Test Co <hello@mail.example.test>',
  CONTACT_EMAIL: 'inbox@mail.example.test',
};

const smtp = {
  EMAIL_PROVIDER: 'smtp',
  SMTP_HOST: 'smtp.example.test',
  SMTP_PORT: '465',
  SMTP_SECURE: 'true',
  SMTP_USER: 'hello@mail.example.test',
  SMTP_PASS: 'p@ss word#1',
};

describe('parseEnv', () => {
  it('defaults to the console email provider in development and applies defaults', () => {
    const cfg = parseEnv(base);
    assert.equal(cfg.email.provider, 'console');
    assert.equal(cfg.email.smtp, undefined);
    assert.equal(cfg.port, 5000);
    assert.equal(cfg.rateLimit.max, 5);
    assert.equal(cfg.rateLimit.windowMs, 15 * 60_000);
    assert.equal(cfg.email.timeZone, 'Africa/Lagos');
    assert.equal(cfg.email.brand.companyName, 'Trans-Atlantic Energies Ltd');
    assert.equal(cfg.trustProxy, 0);
  });

  it('treats blank optional values (as written in .env.example) as unset', () => {
    const cfg = parseEnv({ ...base, PORT: '', EMAIL_PROVIDER: '', SMTP_PASS: '', EMAIL_LOGO_URL: '', RATE_LIMIT_MAX: '', TRUST_PROXY: '' });
    assert.equal(cfg.port, 5000);
    assert.equal(cfg.email.provider, 'console');
    assert.equal(cfg.email.brand.logoUrl, undefined);
  });

  it('builds the SMTP configuration, taking the password literally', () => {
    const cfg = parseEnv({ ...base, ...smtp });
    assert.equal(cfg.email.provider, 'smtp');
    assert.deepEqual(cfg.email.smtp, {
      host: 'smtp.example.test',
      port: 465,
      secure: true,
      user: 'hello@mail.example.test',
      pass: 'p@ss word#1',
    });
  });

  it('derives SMTP_SECURE from the port when not set (465 = implicit TLS, 587 = STARTTLS)', () => {
    assert.equal(parseEnv({ ...base, ...smtp, SMTP_SECURE: '' }).email.smtp?.secure, true);
    assert.equal(parseEnv({ ...base, ...smtp, SMTP_SECURE: '', SMTP_PORT: '587' }).email.smtp?.secure, false);
    assert.equal(parseEnv({ ...base, ...smtp, SMTP_PORT: '' }).email.smtp?.port, 465);
  });

  it('requires host, user and password when the provider is smtp, without echoing values', () => {
    assert.throws(() => parseEnv({ ...base, EMAIL_PROVIDER: 'smtp' }), /SMTP_HOST[\s\S]*SMTP_USER[\s\S]*SMTP_PASS/);
    assert.throws(() => parseEnv({ ...base, ...smtp, SMTP_PASS: '' }), /SMTP_PASS/);
    assert.throws(() => parseEnv({ ...base, ...smtp, SMTP_USER: 'not-an-address' }), /SMTP_USER/);
    try {
      parseEnv({ ...base, ...smtp, SMTP_USER: 'bad user', SMTP_PASS: 'hunter2-secret' });
      assert.fail('should have thrown');
    } catch (err) {
      assert.ok(err instanceof Error);
      assert.ok(!err.message.includes('hunter2-secret'));
    }
  });

  it('does not need SMTP settings when using the console provider', () => {
    assert.doesNotThrow(() => parseEnv({ ...base, EMAIL_PROVIDER: 'console' }));
  });

  it('takes sender and recipients from the environment, with comma-separated recipients', () => {
    const cfg = parseEnv({ ...base, CONTACT_EMAIL: 'a@x.test, b@y.test' });
    assert.equal(cfg.email.from, 'Test Co <hello@mail.example.test>');
    assert.deepEqual(cfg.email.to, ['a@x.test', 'b@y.test']);
  });

  it('keeps Resend available as an alternative provider', () => {
    assert.throws(() => parseEnv({ ...base, EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'your_resend_api_key' }), /RESEND_API_KEY/);
    assert.equal(parseEnv({ ...base, EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_abc123' }).email.provider, 'resend');
  });

  it('defaults to resend in production and refuses the console provider there', () => {
    assert.throws(() => parseEnv({ ...base, NODE_ENV: 'production' }), /RESEND_API_KEY/);
    assert.throws(() => parseEnv({ ...base, NODE_ENV: 'production', EMAIL_PROVIDER: 'console', RESEND_API_KEY: 're_abc' }), /console/);
    const cfg = parseEnv({ ...base, NODE_ENV: 'production', RESEND_API_KEY: 're_abc' });
    assert.equal(cfg.email.provider, 'resend');
    assert.equal(cfg.isProduction, true);
  });

  it('requires the core variables and never echoes secret values in errors', () => {
    assert.throws(() => parseEnv({}), /MONGODB_URI[\s\S]*FRONTEND_URL[\s\S]*EMAIL_FROM[\s\S]*CONTACT_EMAIL/);
    try {
      parseEnv({ ...base, MONGODB_URI: 'postgres://user:supersecret@host/db' });
      assert.fail('should have thrown');
    } catch (err) {
      assert.ok(err instanceof Error);
      assert.ok(!err.message.includes('supersecret'));
    }
  });

  it('rejects malformed addresses, origins and logo URLs', () => {
    assert.throws(() => parseEnv({ ...base, CONTACT_EMAIL: 'not-an-email' }), /CONTACT_EMAIL/);
    assert.throws(() => parseEnv({ ...base, EMAIL_FROM: 'Name <broken>' }), /EMAIL_FROM/);
    assert.throws(() => parseEnv({ ...base, FRONTEND_URL: '*' }), /FRONTEND_URL/);
    assert.throws(() => parseEnv({ ...base, EMAIL_TIMEZONE: 'Mars/Olympus' }), /EMAIL_TIMEZONE/);
    assert.throws(() => parseEnv({ ...base, EMAIL_LOGO_URL: 'http://insecure.test/logo.png' }), /EMAIL_LOGO_URL/);
  });

  it('normalises FRONTEND_URL into origins and uses the https one as the public website in emails', () => {
    const cfg = parseEnv({ ...base, FRONTEND_URL: 'http://localhost:5173/, https://www.example.test/' });
    assert.deepEqual(cfg.frontendOrigins, ['http://localhost:5173', 'https://www.example.test']);
    assert.equal(cfg.email.brand.websiteUrl, 'https://www.example.test');
  });
});
