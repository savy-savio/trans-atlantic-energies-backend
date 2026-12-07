import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { errorHandler } from './middlewares/errorHandler';
import { notFound } from './middlewares/notFound';
import { createApiRouter, type ApiRouterDependencies } from './routes';

export interface AppOptions extends ApiRouterDependencies {
  frontendOrigins: string[];
  trustProxy: number;
}

/** Request body ceiling. The longest legitimate submission is a few KB. */
const BODY_LIMIT = '32kb';

export function createApp(options: AppOptions): Express {
  const app = express();

  app.set('trust proxy', options.trustProxy);

  app.use(helmet());

  app.use(
    cors({
      // Only the configured website origin(s) may call the API from a browser.
      origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) =>
        callback(null, !origin || options.frontendOrigins.includes(origin)),
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Idempotency-Key'],
      maxAge: 600,
    }),
  );

  app.use(express.json({ limit: BODY_LIMIT, strict: true }));

  app.use('/api/v1', createApiRouter(options));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
