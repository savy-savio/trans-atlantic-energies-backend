import { Router, type RequestHandler } from 'express';
import { validateBody } from '../middlewares/validate';
import { createEnquirySchema } from '../validators/enquiry.validator';

/** POST /api/v1/enquiries. Deliberately the only enquiry route: there is no public read/update. */
export function createEnquiryRouter(controller: { submit: RequestHandler }, rateLimiter: RequestHandler): Router {
  const router = Router();
  router.post('/', rateLimiter, validateBody(createEnquirySchema), controller.submit);
  return router;
}
