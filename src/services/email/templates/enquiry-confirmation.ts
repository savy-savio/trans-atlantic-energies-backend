import type { EnquiryRecord } from '../../../models/enquiry.types';
import { escapeHtml } from '../../../utils/escapeHtml';
import { formatSubmissionDate, type RenderedEmail } from './enquiry-notification';
import { detailRow, FONT, renderLayout, type BrandOptions } from './layout';

/**
 * Confirmation sent to the visitor. It deliberately does not repeat the visitor's message: the form
 * is public, so echoing free text would let anyone make our domain deliver text of their choosing
 * to a third party's inbox.
 */
export function renderEnquiryConfirmation(
  enquiry: EnquiryRecord,
  options: { timeZone: string; brand: BrandOptions },
): RenderedEmail {
  const { brand } = options;
  const subject = `We have received your message | ${brand.companyName}`;
  const received = formatSubmissionDate(enquiry.createdAt, options.timeZone);

  const paragraph = (inner: string) =>
    `<p style="${FONT}font-size:15px;line-height:1.65;color:#0f172a;margin:0 0 14px;">${inner}</p>`;

  const bodyHtml = `    <tr><td class="px" style="padding:24px 20px 6px;">
      ${paragraph(`Dear ${escapeHtml(enquiry.fullName)},`)}
      ${paragraph(`Thank you for contacting <strong>${escapeHtml(brand.companyName)}</strong>. This email confirms that we have received your message, and a member of our team will get back to you as soon as possible.`)}
    </td></tr>
    <tr><td style="padding:0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e8ecf2;">
${detailRow('Subject', escapeHtml(enquiry.subject))}
${detailRow('Received', escapeHtml(received))}
${detailRow('Reference', escapeHtml(enquiry.id))}
      </table>
    </td></tr>
    <tr><td class="px" style="padding:20px 20px 8px;">
      ${paragraph('If you need to add anything, simply reply to this email.')}
      ${paragraph(`Kind regards,<br><strong>${escapeHtml(brand.companyName)}</strong>`)}
    </td></tr>`;

  const html = renderLayout({
    brand,
    title: subject,
    preheader: 'Your message has been received. Our team will be in touch shortly.',
    eyebrow: brand.companyName,
    heading: 'We have received your message',
    bodyHtml,
    footerHtml:
      'You are receiving this because this email address was used to submit the contact form on our website. If that was not you, you can safely ignore this email.',
  });

  const text = [
    `Dear ${enquiry.fullName},`,
    '',
    `Thank you for contacting ${brand.companyName}. This email confirms that we have received your message, and a member of our team will get back to you as soon as possible.`,
    '',
    `Subject:   ${enquiry.subject}`,
    `Received:  ${received}`,
    `Reference: ${enquiry.id}`,
    '',
    'If you need to add anything, simply reply to this email.',
    '',
    'Kind regards,',
    brand.companyName,
    '',
    '---',
    'You are receiving this because this email address was used to submit the contact form on our website. If that was not you, you can safely ignore this email.',
  ].join('\n');

  return { subject, html, text };
}
