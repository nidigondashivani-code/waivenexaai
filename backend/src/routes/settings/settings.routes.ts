import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateBody } from '#app/middleware/validate.middleware.js';
import type { SettingsController } from '#app/controllers/settings/settings.controller.js';
import { UpdateAiSettingsDto } from '#app/dto/settings/ai-settings.dto.js';

/** Mounted at `/organizations/:organizationId/settings/ai`. */
export function settingsRoutes(controller: SettingsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/options', rateLimit('settings.options'), authenticate, requirePermissions('settings:read'), controller.options);
  router.get('/', rateLimit('settings.get'), authenticate, requirePermissions('settings:read'), uuidParams('organizationId'), controller.get);
  router.patch(
    '/',
    rateLimit('settings.update'),
    authenticate,
    requirePermissions('settings:update'),
    uuidParams('organizationId'),
    validateBody(UpdateAiSettingsDto),
    controller.update,
  );
  router.post(
    '/reset',
    rateLimit('settings.reset'),
    authenticate,
    requirePermissions('settings:update'),
    uuidParams('organizationId'),
    controller.reset,
  );
  return router;
}
