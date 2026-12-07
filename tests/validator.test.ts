import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createEnquirySchema } from '../src/validators/enquiry.validator';

const valid = {
  fullName: '  Ada   Okafor ',
  email: ' Ada.Okafor@Example.COM ',
  phone: '+234 813 685 2193',
  companyName: 'Okafor Logistics',
  subject: 'Product enquiry',
  message: 'We would like a quotation for 20 drums of lubricant.',
};

function errorsOf(input: unknown): Record<string, string> {
  const result = createEnquirySchema.safeParse(input);
  assert.equal(result.success, false);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]));
}

describe('createEnquirySchema', () => {
  it('accepts a valid submission and normalises it', () => {
    const result = createEnquirySchema.parse(valid);
    assert.equal(result.fullName, 'Ada Okafor');
    assert.equal(result.email, 'ada.okafor@example.com');
    assert.equal(result.phone, '+234 813 685 2193');
    assert.equal(result.companyName, 'Okafor Logistics');
  });

  it('treats phone and company as optional (missing, empty, whitespace, null)', () => {
    for (const blank of [undefined, '', '   ', null]) {
      const result = createEnquirySchema.parse({ ...valid, phone: blank, companyName: blank });
      assert.equal(result.phone, undefined);
      assert.equal(result.companyName, undefined);
    }
  });

  it('rejects invalid email addresses', () => {
    for (const email of ['not-an-email', 'a@b', '@example.com', 'a b@example.com', 'a@example']) {
      assert.equal(errorsOf({ ...valid, email }).email, 'Please enter a valid email address.', email);
    }
  });

  it('rejects empty required fields', () => {
    const errors = errorsOf({ fullName: ' ', email: '', subject: '', message: '   ' });
    assert.ok(errors.fullName);
    assert.ok(errors.email);
    assert.ok(errors.subject);
    assert.ok(errors.message);
  });

  it('rejects missing fields and non-string values', () => {
    const errors = errorsOf({ fullName: 42, email: { $ne: '' }, subject: ['x'], message: null });
    assert.ok(errors.fullName && errors.email && errors.subject && errors.message);
  });

  it('rejects a malformed phone number', () => {
    assert.equal(errorsOf({ ...valid, phone: 'call me maybe' }).phone, 'Please enter a valid phone number.');
  });

  it('enforces length limits', () => {
    assert.ok(errorsOf({ ...valid, message: 'x'.repeat(5001) }).message);
    assert.ok(errorsOf({ ...valid, message: 'too short' }).message);
    assert.ok(errorsOf({ ...valid, fullName: 'x'.repeat(101) }).fullName);
    assert.ok(errorsOf({ ...valid, subject: 'x'.repeat(151) }).subject);
    assert.ok(errorsOf({ ...valid, companyName: 'x'.repeat(151) }).companyName);
  });

  it('strips control characters and header-injection newlines from single-line fields', () => {
    const result = createEnquirySchema.parse({
      ...valid,
      fullName: 'Ada\r\nBcc: attacker@evil.test\u0000',
      subject: 'Hello\nWorld‮',
    });
    assert.equal(result.fullName, 'Ada Bcc: attacker@evil.test');
    assert.equal(result.subject, 'Hello World');
  });

  it('keeps line breaks in the message but removes control characters', () => {
    const result = createEnquirySchema.parse({ ...valid, message: 'Line one\r\nLine two\u0000\n\n\n\nLine three' });
    assert.equal(result.message, 'Line one\nLine two\n\nLine three');
  });

  it('leaves HTML as plain text (it is escaped when rendered, not mangled when stored)', () => {
    const result = createEnquirySchema.parse({ ...valid, message: 'Pressure is < 5 bar & rising <b>now</b>' });
    assert.equal(result.message, 'Pressure is < 5 bar & rising <b>now</b>');
  });

  it('passes the honeypot field through so the controller can act on it', () => {
    assert.equal(createEnquirySchema.parse({ ...valid, website: 'http://spam.test' }).website, 'http://spam.test');
  });

  it('drops unknown fields', () => {
    const result = createEnquirySchema.parse({ ...valid, status: 'CLOSED', isAdmin: true }) as Record<string, unknown>;
    assert.equal(result.status, undefined);
    assert.equal(result.isAdmin, undefined);
  });
});
