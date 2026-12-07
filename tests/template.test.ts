import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { EnquiryRecord } from '../src/models/enquiry.types';
import { renderEnquiryConfirmation } from '../src/services/email/templates/enquiry-confirmation';
import { renderEnquiryNotification } from '../src/services/email/templates/enquiry-notification';

const brand = { companyName: 'Trans-Atlantic Energies Ltd', websiteUrl: 'https://www.example.test' };
const options = { timeZone: 'Africa/Lagos', brand };

const enquiry: EnquiryRecord = {
  id: '65f0c0ffee0000000000abcd',
  fullName: 'Ada Okafor',
  email: 'ada@example.test',
  phone: '+234 813 685 2193',
  companyName: 'Okafor Logistics',
  subject: 'Product enquiry',
  message: 'Hello,\nWe need a quote.\n<script>alert(1)</script>',
  status: 'NEW',
  notification: { status: 'PENDING', attempts: 0 },
  confirmation: { status: 'PENDING', attempts: 0 },
  createdAt: new Date('2026-12-05T17:20:00Z'),
  updatedAt: new Date('2026-12-05T17:20:00Z'),
};

describe('renderEnquiryNotification (to the company)', () => {
  it('includes every field the company needs, in HTML and plain text, with branding', () => {
    const { subject, html, text } = renderEnquiryNotification(enquiry, options);
    assert.equal(subject, 'New website enquiry: Product enquiry');
    for (const part of ['Ada Okafor', 'ada@example.test', '+234 813 685 2193', 'Okafor Logistics', 'Product enquiry', 'We need a quote.']) {
      assert.ok(html.includes(part), `html missing ${part}`);
      assert.ok(text.includes(part), `text missing ${part}`);
    }
    assert.ok(html.includes('5 December 2026'));
    assert.ok(html.includes('18:20'), 'date is shown in the configured time zone (Lagos, UTC+1)');
    assert.ok(html.includes('Trans-Atlantic Energies Ltd'));
    assert.ok(html.includes('width:100%;max-width:600px'), 'responsive container');
    assert.ok(html.includes('@media'), 'mobile styles');
  });

  it('escapes visitor-supplied HTML', () => {
    const { html } = renderEnquiryNotification(
      { ...enquiry, fullName: '<img src=x onerror=alert(1)>', subject: 'a "quoted" & <b>bold</b> subject' },
      options,
    );
    assert.ok(!html.includes('<script>'));
    assert.ok(!html.includes('<img src=x'));
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.ok(html.includes('a &quot;quoted&quot; &amp; &lt;b&gt;bold&lt;/b&gt; subject'));
  });

  it('omits company and phone rows when not provided', () => {
    const { html, text } = renderEnquiryNotification({ ...enquiry, phone: undefined, companyName: undefined }, options);
    assert.ok(!html.includes('>Company<'));
    assert.ok(!html.includes('>Phone<'));
    assert.ok(!text.includes('Company:'));
    assert.ok(!text.includes('Phone:'));
  });
});

describe('renderEnquiryConfirmation (to the visitor)', () => {
  it('thanks the visitor by name, confirms receipt and carries the branding', () => {
    const { subject, html, text } = renderEnquiryConfirmation(enquiry, options);
    assert.match(subject, /received/i);
    assert.ok(subject.includes('Trans-Atlantic Energies Ltd'));
    for (const out of [html, text]) {
      assert.ok(out.includes('Dear Ada Okafor'));
      assert.ok(out.includes('Trans-Atlantic Energies Ltd'));
      assert.ok(out.includes('Product enquiry'));
      assert.ok(out.includes('65f0c0ffee0000000000abcd'));
    }
    assert.ok(html.includes('www.example.test'));
    assert.ok(html.includes('@media'));
  });

  it('does not echo the visitor message or personal contact details', () => {
    const { html, text } = renderEnquiryConfirmation(enquiry, options);
    for (const out of [html, text]) {
      assert.ok(!out.includes('We need a quote.'));
      assert.ok(!out.includes('+234 813 685 2193'));
    }
  });

  it('escapes the visitor name and subject', () => {
    const { html } = renderEnquiryConfirmation({ ...enquiry, fullName: '<b>Eve</b>', subject: '<i>x</i> & y' }, options);
    assert.ok(!html.includes('<b>Eve</b>'));
    assert.ok(html.includes('&lt;b&gt;Eve&lt;/b&gt;'));
    assert.ok(html.includes('&lt;i&gt;x&lt;/i&gt; &amp; y'));
  });

  it('shows the logo only when one is configured', () => {
    assert.ok(!renderEnquiryConfirmation(enquiry, options).html.includes('<img'));
    const withLogo = renderEnquiryConfirmation(enquiry, { ...options, brand: { ...brand, logoUrl: 'https://cdn.example.test/logo.png' } });
    assert.ok(withLogo.html.includes('<img src="https://cdn.example.test/logo.png"'));
  });
});
