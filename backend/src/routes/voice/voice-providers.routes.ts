import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery, validateBody } from '#app/middleware/validate.middleware.js';
import type { VoiceProvidersController } from '#app/controllers/voice/voice-providers.controller.js';
import { ProviderApiKeyDto, ProviderStatusQueryDto, RegisterProviderDto, TestProviderDto, UpdateProviderDto } from '#app/dto/voice/provider.dto.js';

/** Mounted at `/organizations/:organizationId/voice/providers`. */
export function voiceProvidersRoutes(controller: VoiceProvidersController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/', rateLimit('voiceProviders.list'), authenticate, requirePermissions('voice:read'), uuidParams('organizationId'), controller.list);
  router.get(
    '/status',
    rateLimit('voiceProviders.status'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateQuery(ProviderStatusQueryDto),
    controller.status,
  );
  router.get(
    '/health',
    rateLimit('voiceProviders.healthAll'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    controller.healthAll,
  );
  router.post(
    '/test',
    rateLimit('voiceProviders.testDefault'),
    authenticate,
    requirePermissions('voice:manage'),
    uuidParams('organizationId'),
    validateBody(TestProviderDto),
    controller.testDefault,
  );
  router.post(
    '/',
    rateLimit('voiceProviders.register'),
    authenticate,
    requirePermissions('voice:manage'),
    uuidParams('organizationId'),
    validateBody(RegisterProviderDto),
    controller.register,
  );
  router.get('/:id', rateLimit('voiceProviders.get'), authenticate, requirePermissions('voice:read'), uuidParams('organizationId'), controller.get);
  router.patch(
    '/:id',
    rateLimit('voiceProviders.update'),
    authenticate,
    requirePermissions('voice:manage'),
    uuidParams('organizationId', 'id'),
    validateBody(UpdateProviderDto),
    controller.update,
  );
  router.put(
    '/:id/api-key',
    rateLimit('voiceProviders.putKey'),
    authenticate,
    requirePermissions('voice:manage'),
    uuidParams('organizationId', 'id'),
    validateBody(ProviderApiKeyDto),
    controller.putKey,
  );
  router.delete(
    '/:id/api-key',
    rateLimit('voiceProviders.deleteKey'),
    authenticate,
    requirePermissions('voice:manage'),
    uuidParams('organizationId', 'id'),
    controller.deleteKey,
  );
  router.post(
    '/:id/test',
    rateLimit('voiceProviders.test'),
    authenticate,
    requirePermissions('voice:manage'),
    uuidParams('organizationId', 'id'),
    controller.test,
  );
  router.post(
    '/:id/health',
    rateLimit('voiceProviders.health'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId', 'id'),
    controller.health,
  );
  router.post(
    '/:id/enable',
    rateLimit('voiceProviders.enable'),
    authenticate,
    requirePermissions('voice:manage'),
    uuidParams('organizationId', 'id'),
    controller.enable,
  );
  router.post(
    '/:id/disable',
    rateLimit('voiceProviders.disable'),
    authenticate,
    requirePermissions('voice:manage'),
    uuidParams('organizationId', 'id'),
    controller.disable,
  );
  router.post(
    '/:id/default',
    rateLimit('voiceProviders.makeDefault'),
    authenticate,
    requirePermissions('voice:manage'),
    uuidParams('organizationId', 'id'),
    controller.makeDefault,
  );
  router.post(
    '/:id/sync',
    rateLimit('voiceProviders.sync'),
    authenticate,
    requirePermissions('voice:manage'),
    uuidParams('organizationId', 'id'),
    controller.sync,
  );
  router.delete(
    '/:id',
    rateLimit('voiceProviders.remove'),
    authenticate,
    requirePermissions('voice:manage'),
    uuidParams('organizationId', 'id'),
    controller.remove,
  );
  return router;
}
