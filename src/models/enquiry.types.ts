export const ENQUIRY_STATUSES = ['NEW', 'READ', 'RESPONDED', 'CLOSED'] as const;
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];

/**
 * Delivery state of an outgoing email for an enquiry.
 * SKIPPED is only used for enquiries stored before confirmation emails existed.
 */
export const NOTIFICATION_STATUSES = ['PENDING', 'SENT', 'FAILED', 'SKIPPED'] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

/** The two emails sent for every enquiry. */
export type EmailKind = 'company' | 'visitor';

export interface EnquiryNotification {
  status: NotificationStatus;
  attempts: number;
  lastAttemptAt?: Date;
  sentAt?: Date;
  lastError?: string;
}

/** What the visitor submits (already validated and sanitised). */
export interface NewEnquiry {
  fullName: string;
  email: string;
  phone?: string;
  companyName?: string;
  subject: string;
  message: string;
}

/** An enquiry as the rest of the application sees it, independent of Mongoose. */
export interface EnquiryRecord extends NewEnquiry {
  id: string;
  status: EnquiryStatus;
  /** The email to the company mailbox (CONTACT_EMAIL). */
  notification: EnquiryNotification;
  /** The confirmation email to the visitor. */
  confirmation: EnquiryNotification;
  createdAt: Date;
  updatedAt: Date;
}
