import { Router, type RequestHandler } from 'express';
import { createEnquiryController } from '../controllers/enquiry.controller';
import { createHealthController } from '../controllers/health.controller';
import { createEnquiryRateLimiter, type RateLimitConfig } from '../middlewares/rateLimiter';
import type { EnquiryService } from '../services/enquiry.service';
import { createEnquiryRouter } from './enquiry.routes';
import { createHealthRouter } from './health.routes';

export interface ApiRouterDependencies {
  enquiryService: EnquiryService;
  isDatabaseReady: () => boolean;
  rateLimit: RateLimitConfig;
  /** Tests may substitute the limiter. */
  enquiryRateLimiter?: RequestHandler;
}

/** Mounted at /api/v1 */
export function createApiRouter(deps: ApiRouterDependencies): Router {
  const router = Router();
  router.use('/health', createHealthRouter(createHealthController(deps.isDatabaseReady)));
  router.use(
    '/enquiries',
    createEnquiryRouter(
      createEnquiryController(deps.enquiryService),
      deps.enquiryRateLimiter ?? createEnquiryRateLimiter(deps.rateLimit),
    ),
  );
  return router;
}
