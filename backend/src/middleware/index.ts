import type { RequestHandler } from 'express';
import { join } from 'node:path';
import type { Container } from '#app/container/index.js';
import { fileTooLarge } from '#app/services/storage/storage.service.js';
import { createAuthenticate } from './authenticate.middleware.js';
import { createRequirePermissions, createRequireRoles } from './authorize.middleware.js';
import { createOAuth, type OAuthSteps } from './oauth.middleware.js';
import { createRateLimiters, type RateLimiters } from './rate-limit.middleware.js';
import { uploadFile } from './upload.middleware.js';
import { createCheckCredits, createRequireActiveSubscription, createRequireFeature, createRequireSuperAdmin } from './subscription.middleware.js';

/**
 * Middleware that needs services, shared by every route file. Routes list them in this order:
 * rate limit → authenticate → role → permission → validation → controller.
 */
export interface RouteGuards extends RateLimiters {
  authenticate: RequestHandler;
  /** Same as `authenticate`, under the name the subscription guards are documented with */
  authenticateUser: RequestHandler;
  /** 402 SUBSCRIPTION_REQUIRED unless the organization's trial is running or its plan is paid */
  requireActiveSubscription: RequestHandler;
  /** 402 unless the organization's plan includes the feature (read from the plan table) */
  requireFeature: ReturnType<typeof createRequireFeature>;
  /** 402 INSUFFICIENT_CREDITS unless the wallet holds at least this many credits */
  checkCredits: ReturnType<typeof createCheckCredits>;
  /** The organization's owner only (never an API key) */
  requireOrganizationOwner: RequestHandler;
  /** A platform administrator only */
  requireSuperAdmin: RequestHandler;
  requireRoles: ReturnType<typeof createRequireRoles>;
  requirePermissions: ReturnType<typeof createRequirePermissions>;
  oauth: OAuthSteps;
  /** Streams one file to a temporary folder under STORAGE_DIR (never buffered in memory). */
  storageUpload: (field: string) => RequestHandler;
}

export function createRouteGuards({ config, services }: Container): RouteGuards {
  const maxBytes = Math.min(config.get('STORAGE_MAX_UPLOAD_MB') * 1024 * 1024, 2_147_483_647);
  const authenticate = createAuthenticate(services.apiKeyAuthService, services.tokenService, services.sessionService);
  const requireRoles = createRequireRoles(services.membershipResolver);
  const planAccess = services.planAccessService;
  return {
    ...createRateLimiters(config, services.rateLimitStorage),
    authenticate,
    authenticateUser: authenticate,
    requireActiveSubscription: createRequireActiveSubscription(services.membershipResolver, planAccess),
    requireFeature: createRequireFeature(services.membershipResolver, planAccess),
    checkCredits: createCheckCredits(services.membershipResolver, services.creditService),
    requireOrganizationOwner: requireRoles('OWNER'),
    requireSuperAdmin: createRequireSuperAdmin(services.platformService),
    requireRoles,
    requirePermissions: createRequirePermissions(services.membershipResolver, (organizationId) => planAccess.assertSubscription(organizationId)),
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
