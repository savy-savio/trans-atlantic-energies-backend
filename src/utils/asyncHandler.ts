import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Forwards rejected promises to the error middleware (works on Express 4 and 5). */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
