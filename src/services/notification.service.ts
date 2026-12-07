import type { EnquiryRecord } from '../models/enquiry.types';
import type { EmailProvider, EmailSendResult } from './email';
import { renderEnquiryConfirmation } from './email/templates/enquiry-confirmation';
import { renderEnquiryNotification } from './email/templates/enquiry-notification';
import type { BrandOptions } from './email/templates/layout';

export interface EnquiryNotifierConfig {
  /** Sender: comes from EMAIL_FROM. */
  from: string;
  /** Recipients of the company email: come from CONTACT_EMAIL. */
  to: string[];
  timeZone: string;
  brand: BrandOptions;
}

/** Builds the enquiry emails and hands them to whichever EmailProvider is configured. */
export class EnquiryNotifier {
  constructor(
    private readonly mailer: EmailProvider,
    private readonly config: EnquiryNotifierConfig,
  ) {}

  get providerName(): string {
    return this.mailer.name;
  }

  /** Email to the company mailbox with the visitor's details. Reply-To is the visitor. */
  notify(enquiry: EnquiryRecord): Promise<EmailSendResult> {
    const { subject, html, text } = renderEnquiryNotification(enquiry, this.renderOptions());
    return this.mailer.send({
      from: this.config.from,
      to: this.config.to,
      replyTo: enquiry.email, // "Reply" in the inbox goes straight to the visitor
      subject,
      html,
      text,
      idempotencyKey: `enquiry-${enquiry.id}`,
    });
  }

  /** Branded confirmation to the visitor. */
  sendConfirmation(enquiry: EnquiryRecord): Promise<EmailSendResult> {
    const { subject, html, text } = renderEnquiryConfirmation(enquiry, this.renderOptions());
    return this.mailer.send({
      from: this.config.from,
      to: [enquiry.email],
      subject,
      html,
      text,
      idempotencyKey: `enquiry-${enquiry.id}-confirmation`,
    });
  }

  private renderOptions() {
    return { timeZone: this.config.timeZone, brand: this.config.brand };
  }
}
