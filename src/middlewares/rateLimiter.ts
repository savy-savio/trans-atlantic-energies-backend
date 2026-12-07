import rateLimit from 'express-rate-limit';
import type { RequestHandler } from 'express';

export interface RateLimitConfig {
  windowMs: number;
  max: number;
}

/** Per-IP limit for the public enquiry endpoint. Stops form spam and email flooding. */
export function createEnquiryRateLimiter(config: RateLimitConfig): RequestHandler {
  return rateLimit({
    windowMs: config.windowMs,
    limit: config.max,
    standardHeaders: true, // RateLimit-* and Retry-After headers
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        message: 'You have sent several messages in a short time. Please wait a few minutes and try again.',
      });
    },
  });
}
