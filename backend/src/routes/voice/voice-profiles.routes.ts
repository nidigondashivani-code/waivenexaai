import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery, validateBody } from '#app/middleware/validate.middleware.js';
import type { VoiceProfilesController } from '#app/controllers/voice/voice-profiles.controller.js';
import { CreateProfileDto, ProfileListQueryDto, TestProfileDto, TestUnsavedProfileDto, UpdateProfileDto } from '#app/dto/voice/profile.dto.js';

/** Mounted at `/organizations/:organizationId/voice/profiles`. */
export function voiceProfilesRoutes(controller: VoiceProfilesController, { rateLimit, authenticate, requirePermissions, synthesisRateLimit }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/',
    rateLimit('voiceProfiles.list'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateQuery(ProfileListQueryDto),
    controller.list,
  );
  router.post(
    '/',
    rateLimit('voiceProfiles.create'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId'),
    validateBody(CreateProfileDto),
    controller.create,
  );
  router.post(
    '/test',
    synthesisRateLimit('voiceProfiles.testUnsaved'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateBody(TestUnsavedProfileDto),
    controller.testUnsaved,
  );
  router.get(
    '/:id',
    rateLimit('voiceProfiles.get'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId', 'id'),
    controller.get,
  );
  router.put(
    '/:id',
    rateLimit('voiceProfiles.update'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    validateBody(UpdateProfileDto),
    controller.update,
  );
  router.patch(
    '/:id',
    rateLimit('voiceProfiles.patch'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    validateBody(UpdateProfileDto),
    controller.patch,
  );
  router.post(
    '/:id/duplicate',
    rateLimit('voiceProfiles.duplicate'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    controller.duplicate,
  );
  router.post(
    '/:id/default',
    rateLimit('voiceProfiles.makeDefault'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    controller.makeDefault,
  );
  router.post(
    '/:id/test',
    synthesisRateLimit('voiceProfiles.test'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId', 'id'),
    validateBody(TestProfileDto),
    controller.test,
  );
  router.delete(
    '/:id',
    rateLimit('voiceProfiles.remove'),
    authenticate,
    requirePermissions('voice:delete'),
    uuidParams('organizationId', 'id'),
    controller.remove,
  );
  return router;
}
