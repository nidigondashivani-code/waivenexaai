import type { RequestHandler } from 'express';
import { join } from 'node:path';
import type { Container } from '#app/container/index.js';
import { fileTooLarge } from '#app/services/storage/storage.service.js';
import { createAuthenticate } from './authenticate.middleware.js';
import { createRequirePermissions, createRequireRoles } from './authorize.middleware.js';
import { createOAuth, type OAuthSteps } from './oauth.middleware.js';
import { createRateLimiters, type RateLimiters } from './rate-limit.middleware.js';
import { uploadFile } from './upload.middleware.js';

/**
 * Middleware that needs services, shared by every route file. Routes list them in this order:
 * rate limit → authenticate → role → permission → validation → controller.
 */
export interface RouteGuards extends RateLimiters {
  authenticate: RequestHandler;
  requireRoles: ReturnType<typeof createRequireRoles>;
  requirePermissions: ReturnType<typeof createRequirePermissions>;
  oauth: OAuthSteps;
  /** Streams one file to a temporary folder under STORAGE_DIR (never buffered in memory). */
  storageUpload: (field: string) => RequestHandler;
}

export function createRouteGuards({ config, services }: Container): RouteGuards {
  const maxBytes = Math.min(config.get('STORAGE_MAX_UPLOAD_MB') * 1024 * 1024, 2_147_483_647);
  return {
    ...createRateLimiters(config, services.rateLimitStorage),
    authenticate: createAuthenticate(services.apiKeyAuthService, services.tokenService, services.sessionService),
    requireRoles: createRequireRoles(services.membershipResolver),
    requirePermissions: createRequirePermissions(services.membershipResolver, services.subscriptionGuard),
    oauth: createOAuth(config),
    storageUpload: (field) =>
      uploadFile(field, {
        dest: join(config.get('STORAGE_DIR'), '.uploads'),
        defParamCharset: 'utf8',
        limits: { fileSize: maxBytes, files: 1, fields: 10 },
        tooLarge: () => fileTooLarge(services.storageService.maxUploadBytes),
      }),
  };
}
