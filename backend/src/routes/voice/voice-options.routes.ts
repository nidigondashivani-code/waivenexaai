import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams } from '#app/middleware/validate.middleware.js';
import type { VoiceOptionsController } from '#app/controllers/voice/voice-options.controller.js';

/** Mounted at `/organizations/:organizationId/voice`. */
export function voiceOptionsRoutes(controller: VoiceOptionsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/settings',
    rateLimit('voiceOptions.settings'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    controller.settings,
  );
  router.put(
    '/settings',
    rateLimit('voiceOptions.save'),
    authenticate,
    requirePermissions('voice:manage'),
    uuidParams('organizationId'),
    controller.save,
  );
  router.post(
    '/settings/cache/clear',
    rateLimit('voiceOptions.clear'),
    authenticate,
    requirePermissions('voice:manage'),
    uuidParams('organizationId'),
    controller.clear,
  );
  router.get(
    '/calls/config',
    rateLimit('voiceOptions.config'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    controller.config,
  );
  router.put(
    '/calls/config',
    rateLimit('voiceOptions.saveConfig'),
    authenticate,
    requirePermissions('voice:manage'),
    uuidParams('organizationId'),
    controller.saveConfig,
  );
  return router;
}
