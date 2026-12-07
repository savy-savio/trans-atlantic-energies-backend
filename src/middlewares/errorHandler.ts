import type { ErrorRequestHandler } from 'express';
import { AppError } from '../utils/AppError';
import { logger, serializeError } from '../utils/logger';

interface HttpLikeError {
  type?: string;
  status?: number;
  statusCode?: number;
}

/**
 * Last line of defence. Visitors only ever see the safe messages below: never stack traces,
 * database errors, credentials or provider responses (those go to the server log).
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      code: err.code,
      message: err.message,
      ...(err.fieldErrors ? { errors: err.fieldErrors } : {}),
    });
    return;
  }

  // Errors raised by the body parser (express.json).
  const parserError = (typeof err === 'object' && err !== null ? err : {}) as HttpLikeError;
  switch (parserError.type) {
    case 'entity.parse.failed':
      res.status(400).json({ success: false, code: 'INVALID_JSON', message: 'The request body is not valid JSON.' });
      return;
    case 'entity.too.large':
      res.status(413).json({ success: false, code: 'PAYLOAD_TOO_LARGE', message: 'The submission is too large.' });
      return;
    case 'encoding.unsupported':
    case 'charset.unsupported':
      res.status(415).json({ success: false, code: 'UNSUPPORTED_ENCODING', message: 'Unsupported content encoding.' });
      return;
    default:
      break;
  }

  logger.error('Unhandled error', { method: req.method, path: req.path, ...serializeError(err, true) });
  res.status(500).json({
    success: false,
    code: 'INTERNAL_ERROR',
    message: 'Something went wrong on our side. Please try again later.',
  });
};
