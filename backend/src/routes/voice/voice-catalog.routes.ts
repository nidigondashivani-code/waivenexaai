import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery } from '#app/middleware/validate.middleware.js';
import type { VoiceCatalogController } from '#app/controllers/voice/voice-catalog.controller.js';
import { CatalogListQueryDto } from '#app/dto/voice/list.dto.js';

/** Mounted at `/organizations/:organizationId/voice`. */
export function voiceCatalogRoutes(controller: VoiceCatalogController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/knowledge',
    rateLimit('voiceCatalog.sources'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateQuery(CatalogListQueryDto),
    controller.sources,
  );
  router.post(
    '/knowledge',
    rateLimit('voiceCatalog.createSource'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId'),
    controller.createSource,
  );
  router.patch(
    '/knowledge/:id',
    rateLimit('voiceCatalog.updateSource'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    controller.updateSource,
  );
  router.put(
    '/knowledge/:id/agents',
    rateLimit('voiceCatalog.link'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    controller.link,
  );
  router.post(
    '/knowledge/:id/sync',
    rateLimit('voiceCatalog.sync'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    controller.sync,
  );
  router.post(
    '/workflows/:id/test',
    rateLimit('voiceCatalog.test'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    controller.test,
  );
  router.delete(
    '/knowledge/:id',
    rateLimit('voiceCatalog.deleteSource'),
    authenticate,
    requirePermissions('voice:delete'),
    uuidParams('organizationId', 'id'),
    controller.deleteSource,
  );
  router.get(
    '/workflows',
    rateLimit('voiceCatalog.workflows'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateQuery(CatalogListQueryDto),
    controller.workflows,
  );
  router.post(
    '/workflows',
    rateLimit('voiceCatalog.createWorkflow'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId'),
    controller.createWorkflow,
  );
  router.patch(
    '/workflows/:id',
    rateLimit('voiceCatalog.edit'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    controller.edit,
  );
  router.post(
    '/workflows/:id/duplicate',
    rateLimit('voiceCatalog.duplicate'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    controller.duplicate,
  );
  router.delete(
    '/workflows/:id',
    rateLimit('voiceCatalog.deleteWorkflow'),
    authenticate,
    requirePermissions('voice:delete'),
    uuidParams('organizationId', 'id'),
    controller.deleteWorkflow,
  );
  return router;
}
