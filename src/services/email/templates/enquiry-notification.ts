import type { EnquiryRecord } from '../../../models/enquiry.types';
import { escapeHtml } from '../../../utils/escapeHtml';
import { detailRow, FONT, renderLayout, type BrandOptions } from './layout';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export function formatSubmissionDate(date: Date, timeZone: string): string {
  const formatted = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone }).format(date);
  return `${formatted} (${timeZone})`;
}

/** Renders the email sent to the company. Every visitor-supplied value is HTML-escaped. */
export function renderEnquiryNotification(
  enquiry: EnquiryRecord,
  options: { timeZone: string; brand: BrandOptions },
): RenderedEmail {
  const submitted = formatSubmissionDate(enquiry.createdAt, options.timeZone);
  const subject = `New website enquiry: ${enquiry.subject}`;

  const email = escapeHtml(enquiry.email);
  const rows = [
    detailRow('Full name', escapeHtml(enquiry.fullName)),
    detailRow('Email', `<a href="mailto:${email}" style="color:#0a5fd8;text-decoration:none;">${email}</a>`),
    enquiry.phone
      ? detailRow(
          'Phone',
          `<a href="tel:${escapeHtml(enquiry.phone.replace(/[^\d+]/g, ''))}" style="color:#0a5fd8;text-decoration:none;">${escapeHtml(enquiry.phone)}</a>`,
        )
      : '',
    enquiry.companyName ? detailRow('Company', escapeHtml(enquiry.companyName)) : '',
    detailRow('Subject', `<strong>${escapeHtml(enquiry.subject)}</strong>`),
    detailRow('Submitted', escapeHtml(submitted)),
  ].join('\n');

  const bodyHtml = `    <tr><td style="padding:0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${rows}
      </table>
    </td></tr>
    <tr><td class="px" style="padding:20px;">
      <div style="${FONT}font-size:12px;font-weight:bold;letter-spacing:.05em;text-transform:uppercase;color:#64748b;margin-bottom:8px;">Message</div>
      <div style="${FONT}font-size:15px;line-height:1.6;color:#0f172a;background:#f7f9fc;border:1px solid #e8ecf2;border-radius:8px;padding:14px 16px;white-space:pre-wrap;word-wrap:break-word;">${escapeHtml(enquiry.message)}</div>
    </td></tr>`;

  const html = renderLayout({
    brand: options.brand,
    title: subject,
    preheader: `${enquiry.fullName} sent a message through the website contact form.`,
    eyebrow: `${options.brand.companyName} website`,
    heading: 'New contact enquiry',
    bodyHtml,
    footerHtml: `Press Reply to respond directly to ${escapeHtml(enquiry.fullName)}.<br>Reference: ${escapeHtml(enquiry.id)} &middot; Sent automatically by the website contact form.`,
  });

  const textLines = [
    `NEW CONTACT ENQUIRY (${options.brand.companyName} website)`,
    '',
    `Full name: ${enquiry.fullName}`,
    `Email:     ${enquiry.email}`,
    ...(enquiry.phone ? [`Phone:     ${enquiry.phone}`] : []),
    ...(enquiry.companyName ? [`Company:   ${enquiry.companyName}`] : []),
    `Subject:   ${enquiry.subject}`,
    `Submitted: ${submitted}`,
    '',
    'Message:',
    enquiry.message,
    '',
    `Press Reply to respond directly to the sender. Reference: ${enquiry.id}`,
  ];

  return { subject, html, text: textLines.join('\n') };
}
