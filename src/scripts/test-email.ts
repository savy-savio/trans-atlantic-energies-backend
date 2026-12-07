/**
 * Checks the real email setup from the command line. No database needed.
 *
 *   npm run email:test:dev                          (development)
 *   npm run build && npm run email:test             (production build, e.g. Render shell)
 *   npm run email:test:dev -- visitor@example.com   (send the visitor confirmation to another address)
 *
 * Steps: 1) connect and log in to the SMTP server (sends nothing)
 *        2) send the company notification email to CONTACT_EMAIL
 *        3) send the visitor confirmation email (to the address given, or to CONTACT_EMAIL)
 * Exit code 0 only if every step succeeded.
 */
import { env } from '../config/env';
import { createEmailTools } from '../emailTools';
import type { EnquiryRecord } from '../models/enquiry.types';
import { serializeError } from '../utils/logger';

async function step(label: string, action: () => Promise<unknown>): Promise<boolean> {
  try {
    await action();
    console.log(`  OK    ${label}`);
    return true;
  } catch (err) {
    const { error } = serializeError(err);
    console.log(`  FAIL  ${label}\n        ${String(error)}`);
    return false;
  }
}

async function main(): Promise<number> {
  const { provider, notifier } = createEmailTools();
  const visitorAddress = process.argv[2] ?? env.email.to[0] ?? '';
  console.log(`\nEmail provider: ${provider.name}`);
  if (provider.name === 'console') console.log('  (console provider prints emails and sends nothing; set EMAIL_PROVIDER=smtp to test for real)');
  console.log(`From: ${env.email.from}\nCompany email goes to: ${env.email.to.join(', ')}\nVisitor email goes to: ${visitorAddress}\n`);

  const now = new Date();
  const sample: EnquiryRecord = {
    id: `test-${now.getTime()}`,
    fullName: 'Email Test',
    email: visitorAddress,
    phone: '+234 000 000 0000',
    companyName: 'Test Company',
    subject: 'Email configuration test',
    message: 'This is a test message sent by `npm run email:test` to check the contact form email setup.',
    status: 'NEW',
    notification: { status: 'PENDING', attempts: 0 },
    confirmation: { status: 'PENDING', attempts: 0 },
    createdAt: now,
    updatedAt: now,
  };

  const results = [
    provider.verify ? await step('SMTP connection and login', () => provider.verify!()) : true,
    await step('Company notification email', () => notifier.notify(sample)),
    await step('Visitor confirmation email', () => notifier.sendConfirmation(sample)),
  ];
  const ok = results.every(Boolean);
  console.log(ok ? '\nAll checks passed. Look in the inbox(es) to confirm the emails arrived.\n' : '\nSome checks failed. See README, "Troubleshooting".\n');
  return ok ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(serializeError(err).error);
    process.exit(1);
  },
);
