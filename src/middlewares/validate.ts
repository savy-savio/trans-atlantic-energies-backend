import type { RequestHandler } from 'express';
import type { ZodTypeAny } from 'zod';
import { AppError, type FieldError } from '../utils/AppError';

/** Validates and sanitises req.body with a Zod schema; handlers downstream receive the cleaned data. */
export function validateBody(schema: ZodTypeAny): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      const seen = new Set<string>();
      const fieldErrors: FieldError[] = [];
      for (const issue of result.error.issues) {
        const field = issue.path.join('.') || 'body';
        if (seen.has(field)) continue; // first problem per field is enough for the form
        seen.add(field);
        fieldErrors.push({ field, message: issue.message });
      }
      next(new AppError(400, 'Please check the highlighted fields and try again.', 'VALIDATION_ERROR', fieldErrors));
      return;
    }
    req.body = result.data;
    next();
  };
}
