import 'reflect-metadata';
import express, { type Express } from 'express';
import type { Container } from './container/index.js';
import { API_PREFIX, ENVELOPE_PREFIX } from './constants/api.js';
import { errorHandler, notFound } from './middleware/error.middleware.js';
import { createHttpLogger } from './middleware/http-logger.middleware.js';
import { createRouteGuards } from './middleware/index.js';
import { requestIdMiddleware } from './middleware/request-id.middleware.js';
import { securityMiddleware } from './middleware/security.middleware.js';
import { envelopeRoutes } from './routes/api/index.js';
import { docsRoutes } from './routes/docs.routes.js';
import { apiRouter, apiRoutes } from './routes/index.js';

export interface AppOptions {
  /** Serve Swagger UI at /docs (default true). */
  docs?: boolean;
}

/** Builds the Express application. Used by server.ts and by the e2e tests, so both run the same pipeline. */
export function createApp(container: Container, { docs = true }: AppOptions = {}): Express {
  const { config } = container;
  const app = express();
  app.disable('x-powered-by');
  if (config.get('TRUST_PROXY')) app.set('trust proxy', 1);

  app.use(requestIdMiddleware);
  if (config.get('NODE_ENV') !== 'test') {
    app.use(createHttpLogger(config.get('LOG_FORMAT') ?? (config.isProduction ? 'json' : 'pretty')));
  }
  app.use(securityMiddleware(config));
  if (docs) app.use('/docs', docsRoutes());

  const guards = createRouteGuards(container);
  app.use(API_PREFIX, apiRouter(apiRoutes(container, guards)));
  app.use(ENVELOPE_PREFIX, apiRouter(envelopeRoutes(container, guards)));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
