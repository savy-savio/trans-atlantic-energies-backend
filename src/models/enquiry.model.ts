import { Schema, model, type Types } from 'mongoose';
import {
  ENQUIRY_STATUSES,
  NOTIFICATION_STATUSES,
  type EnquiryNotification,
  type EnquiryStatus,
  type NewEnquiry,
} from './enquiry.types';

export interface EnquiryDocument extends NewEnquiry {
  status: EnquiryStatus;
  notification: EnquiryNotification;
  confirmation?: EnquiryNotification;
  /** Makes a retried or double-submitted request resolve to the same enquiry. */
  dedupeKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type EnquiryLean = EnquiryDocument & { _id: Types.ObjectId };

// Delivery tracking for one outgoing email, so a failed send can be retried later.
const deliverySchema = {
  status: { type: String, enum: NOTIFICATION_STATUSES, default: 'PENDING' },
  attempts: { type: Number, default: 0, min: 0 },
  lastAttemptAt: { type: Date },
  sentAt: { type: Date },
  lastError: { type: String, maxlength: 500 },
};

const enquirySchema = new Schema<EnquiryDocument>(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    phone: { type: String, trim: true, maxlength: 20 },
    companyName: { type: String, trim: true, maxlength: 150 },
    subject: { type: String, required: true, trim: true, maxlength: 150 },
    message: { type: String, required: true, maxlength: 5000 },
    status: { type: String, enum: ENQUIRY_STATUSES, default: 'NEW', required: true },
    notification: deliverySchema, // email to the company mailbox
    confirmation: deliverySchema, // confirmation email to the visitor
    dedupeKey: { type: String, maxlength: 128 },
  },
  { timestamps: true }, // createdAt + updatedAt
);

enquirySchema.index({ createdAt: -1 });
enquirySchema.index({ status: 1, createdAt: -1 });
enquirySchema.index({ 'notification.status': 1, createdAt: 1 });
enquirySchema.index({ 'confirmation.status': 1, createdAt: 1 });
// Unique, but only for documents that have a key (older enquiries have none).
enquirySchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });

export const EnquiryModel = model<EnquiryDocument>('Enquiry', enquirySchema);
