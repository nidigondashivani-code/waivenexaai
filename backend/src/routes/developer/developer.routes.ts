import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery, requireUser, validateBody } from '#app/middleware/validate.middleware.js';
import type { DeveloperController } from '#app/controllers/developer/developer.controller.js';
import { ListApiKeysQueryDto } from '#app/dto/api-keys/api-key.dto.js';
import { CreateOAuthAppDto, CreatePersonalTokenDto, ListApiLogsQueryDto, UpdateOAuthAppDto } from '#app/dto/developer/developer.dto.js';

/** Mounted at `/organizations/:organizationId/developer`. */
export function developerRoutes(controller: DeveloperController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/overview',
    rateLimit('developer.overview'),
    authenticate,
    requirePermissions('developer:access'),
    uuidParams('organizationId'),
    controller.overview,
  );
  router.get(
    '/logs',
    rateLimit('developer.logs'),
    authenticate,
    requirePermissions('developer:access'),
    uuidParams('organizationId'),
    validateQuery(ListApiLogsQueryDto),
    controller.logs,
  );
  router.get(
    '/tokens',
    rateLimit('developer.tokens'),
    authenticate,
    requirePermissions('developer:access'),
    requireUser,
    uuidParams('organizationId'),
    validateQuery(ListApiKeysQueryDto),
    controller.tokens,
  );
  router.get('/tokens/scopes', rateLimit('developer.tokenScopes'), authenticate, requirePermissions('developer:access'), controller.tokenScopes);
  router.post(
    '/tokens',
    rateLimit('developer.createToken'),
    authenticate,
    requirePermissions('developer:access'),
    requireUser,
    uuidParams('organizationId'),
    validateBody(CreatePersonalTokenDto),
    controller.createToken,
  );
  router.post(
    '/tokens/:tokenId/revoke',
    rateLimit('developer.revokeToken'),
    authenticate,
    requirePermissions('developer:access'),
    requireUser,
    uuidParams('organizationId', 'tokenId'),
    controller.revokeToken,
  );
  router.delete(
    '/tokens/:tokenId',
    rateLimit('developer.deleteToken'),
    authenticate,
    requirePermissions('developer:access'),
    requireUser,
    uuidParams('organizationId', 'tokenId'),
    controller.deleteToken,
  );
  router.get(
    '/oauth-apps',
    rateLimit('developer.oauthApps'),
    authenticate,
    requirePermissions('developer:access'),
    uuidParams('organizationId'),
    controller.oauthApps,
  );
  router.post(
    '/oauth-apps',
    rateLimit('developer.createOAuthApp'),
    authenticate,
    requirePermissions('developer:access'),
    uuidParams('organizationId'),
    validateBody(CreateOAuthAppDto),
    controller.createOAuthApp,
  );
  router.get(
    '/oauth-apps/:appId',
    rateLimit('developer.oauthApp'),
    authenticate,
    requirePermissions('developer:access'),
    uuidParams('organizationId', 'appId'),
    controller.oauthApp,
  );
  router.patch(
    '/oauth-apps/:appId',
    rateLimit('developer.updateOAuthApp'),
    authenticate,
    requirePermissions('developer:access'),
    uuidParams('organizationId', 'appId'),
    validateBody(UpdateOAuthAppDto),
    controller.updateOAuthApp,
  );
  router.post(
    '/oauth-apps/:appId/rotate-secret',
    rateLimit('developer.rotateOAuthSecret'),
    authenticate,
    requirePermissions('developer:access'),
    uuidParams('organizationId', 'appId'),
    controller.rotateOAuthSecret,
  );
  router.delete(
    '/oauth-apps/:appId',
    rateLimit('developer.deleteOAuthApp'),
    authenticate,
    requirePermissions('developer:access'),
    uuidParams('organizationId', 'appId'),
    controller.deleteOAuthApp,
  );
  return router;
}
