import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery, validateBody } from '#app/middleware/validate.middleware.js';
import type { ApiKeysController } from '#app/controllers/api-keys/apikeys.controller.js';
import { CreateApiKeyDto, ListApiKeysQueryDto, UpdateApiKeyDto } from '#app/dto/api-keys/api-key.dto.js';

/** Mounted at `/organizations/:organizationId/api-keys`. */
export function apiKeysRoutes(controller: ApiKeysController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/',
    rateLimit('apiKeys.list'),
    authenticate,
    requirePermissions('apikey:read'),
    uuidParams('organizationId'),
    validateQuery(ListApiKeysQueryDto),
    controller.list,
  );
  router.get('/scopes', rateLimit('apiKeys.scopes'), authenticate, requirePermissions('apikey:read'), controller.scopes);
  router.post(
    '/',
    rateLimit('apiKeys.create'),
    authenticate,
    requirePermissions('apikey:create'),
    uuidParams('organizationId'),
    validateBody(CreateApiKeyDto),
    controller.create,
  );
  router.get(
    '/:apiKeyId',
    rateLimit('apiKeys.get'),
    authenticate,
    requirePermissions('apikey:read'),
    uuidParams('organizationId', 'apiKeyId'),
    controller.get,
  );
  router.get(
    '/:apiKeyId/usage',
    rateLimit('apiKeys.usage'),
    authenticate,
    requirePermissions('apikey:read'),
    uuidParams('organizationId', 'apiKeyId'),
    controller.usage,
  );
  router.patch(
    '/:apiKeyId',
    rateLimit('apiKeys.update'),
    authenticate,
    requirePermissions('apikey:update'),
    uuidParams('organizationId', 'apiKeyId'),
    validateBody(UpdateApiKeyDto),
    controller.update,
  );
  router.post(
    '/:apiKeyId/regenerate',
    rateLimit('apiKeys.regenerate'),
    authenticate,
    requirePermissions('apikey:create'),
    uuidParams('organizationId', 'apiKeyId'),
    controller.regenerate,
  );
  router.post(
    '/:apiKeyId/revoke',
    rateLimit('apiKeys.revoke'),
    authenticate,
    requirePermissions('apikey:delete'),
    uuidParams('organizationId', 'apiKeyId'),
    controller.revoke,
  );
  router.delete(
    '/:apiKeyId',
    rateLimit('apiKeys.remove'),
    authenticate,
    requirePermissions('apikey:delete'),
    uuidParams('organizationId', 'apiKeyId'),
    controller.remove,
  );
  return router;
}
