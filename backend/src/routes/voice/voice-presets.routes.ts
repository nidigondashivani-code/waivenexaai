import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery } from '#app/middleware/validate.middleware.js';
import type { VoicePresetsController } from '#app/controllers/voice/voice-presets.controller.js';
import { VoiceListQueryDto } from '#app/dto/voice/list.dto.js';

/** Mounted at `/organizations/:organizationId/voice`. */
export function voicePresetsRoutes(controller: VoicePresetsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/changer/presets',
    rateLimit('voicePresets.list'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateQuery(VoiceListQueryDto),
    controller.list,
  );
  router.post(
    '/changer/presets',
    rateLimit('voicePresets.create'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId'),
    controller.create,
  );
  router.patch(
    '/changer/presets/:id',
    rateLimit('voicePresets.edit'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    controller.edit,
  );
  router.post(
    '/changer/presets/:id/default',
    rateLimit('voicePresets.makeDefault'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    controller.makeDefault,
  );
  router.post(
    '/changer/presets/:id/duplicate',
    rateLimit('voicePresets.duplicate'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    controller.duplicate,
  );
  router.delete(
    '/changer/presets/:id',
    rateLimit('voicePresets.remove'),
    authenticate,
    requirePermissions('voice:delete'),
    uuidParams('organizationId', 'id'),
    controller.remove,
  );
  return router;
}
