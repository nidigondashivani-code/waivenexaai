import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery, requireUser, validateBody } from '#app/middleware/validate.middleware.js';
import type { IntegrationsController } from '#app/controllers/integrations/integrations.controller.js';
import { ConnectIntegrationDto, ListIntegrationsQueryDto, StartOAuthDto } from '#app/dto/integrations/integration.dto.js';

/** Mounted at `/organizations/:organizationId/integrations`. */
export function integrationsRoutes(controller: IntegrationsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/',
    rateLimit('integrations.catalog'),
    authenticate,
    requirePermissions('integration:read'),
    uuidParams('organizationId'),
    validateQuery(ListIntegrationsQueryDto),
    controller.catalog,
  );
  router.get(
    '/:provider',
    rateLimit('integrations.get'),
    authenticate,
    requirePermissions('integration:read'),
    uuidParams('organizationId'),
    controller.get,
  );
  router.post(
    '/:provider/connect',
    rateLimit('integrations.connect'),
    authenticate,
    requirePermissions('integration:manage'),
    requireUser,
    uuidParams('organizationId'),
    validateBody(ConnectIntegrationDto),
    controller.connect,
  );
  router.post(
    '/:provider/oauth/start',
    rateLimit('integrations.startOAuth'),
    authenticate,
    requirePermissions('integration:manage'),
    requireUser,
    uuidParams('organizationId'),
    validateBody(StartOAuthDto),
    controller.startOAuth,
  );
  router.post(
    '/:provider/test',
    rateLimit('integrations.test'),
    authenticate,
    requirePermissions('integration:manage'),
    uuidParams('organizationId'),
    controller.test,
  );
  router.post(
    '/:provider/reconnect',
    rateLimit('integrations.reconnect'),
    authenticate,
    requirePermissions('integration:manage'),
    requireUser,
    uuidParams('organizationId'),
    controller.reconnect,
  );
  router.delete(
    '/:provider',
    rateLimit('integrations.disconnect'),
    authenticate,
    requirePermissions('integration:manage'),
    uuidParams('organizationId'),
    controller.disconnect,
  );
  return router;
}
