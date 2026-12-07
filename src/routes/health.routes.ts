import { Router, type RequestHandler } from 'express';

export function createHealthRouter(controller: { check: RequestHandler }): Router {
  const router = Router();
  router.get('/', controller.check);
  return router;
}
