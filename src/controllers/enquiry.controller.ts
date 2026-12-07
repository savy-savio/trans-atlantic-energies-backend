import type { RequestHandler } from 'express';
import type { EnquiryService } from '../services/enquiry.service';
import type { EnquirySubmission } from '../validators/enquiry.validator';
import { asyncHandler } from '../utils/asyncHandler';
import { logger } from '../utils/logger';

const SUCCESS_MESSAGE =
  'Thank you for contacting Shensol Oil. Your enquiry has been received and our team will get back to you shortly.';

export function createEnquiryController(service: EnquiryService): { submit: RequestHandler } {
  return {
    submit: asyncHandler(async (req, res) => {
      // req.body was already validated and sanitised by validateBody(createEnquirySchema).
      const { website, ...enquiry } = req.body as EnquirySubmission;

      // Honeypot filled in: it is a bot. Answer as if it worked, store and send nothing.
      if (website && website.trim() !== '') {
        logger.warn('Honeypot field filled; submission discarded');
        res.status(201).json({ success: true, message: SUCCESS_MESSAGE });
        return;
      }

      // Optional: a client may send a unique Idempotency-Key per form submission so a retried request is never processed twice.
      const idempotencyKey = req.get('Idempotency-Key')?.trim().slice(0, 128) || undefined;
      const result = await service.submit(enquiry, { idempotencyKey });

      // The visitor's enquiry is safe at this point, whether or not the emails went out (or this was a repeat).
      res.status(201).json({
        success: true,
        message: SUCCESS_MESSAGE,
        data: { reference: result.id, receivedAt: result.createdAt.toISOString() },
      });
    }),
  };
}
