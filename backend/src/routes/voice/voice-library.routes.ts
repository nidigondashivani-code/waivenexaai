import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery, requireUser, validateBody } from '#app/middleware/validate.middleware.js';
import type { VoiceLibraryController } from '#app/controllers/voice/voice-library.controller.js';
import { FavoriteDto, LibraryQueryDto, VoiceDetailQueryDto } from '#app/dto/voice/library.dto.js';

/** Mounted at `/organizations/:organizationId/voice/library`. */
export function voiceLibraryRoutes(controller: VoiceLibraryController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    ['/', '/search'],
    rateLimit('voiceLibrary.list'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateQuery(LibraryQueryDto),
    controller.list,
  );
  router.get(
    '/facets',
    rateLimit('voiceLibrary.facets'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    controller.facets,
  );
  router.post(
    '/refresh',
    rateLimit('voiceLibrary.refresh'),
    authenticate,
    requirePermissions('voice:manage'),
    uuidParams('organizationId'),
    controller.refresh,
  );
  router.get(
    '/:voiceId',
    rateLimit('voiceLibrary.get'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateQuery(VoiceDetailQueryDto),
    controller.get,
  );
  router.post(
    '/:voiceId/favorite',
    rateLimit('voiceLibrary.favorite'),
    authenticate,
    requirePermissions('voice:read'),
    requireUser,
    uuidParams('organizationId'),
    validateBody(FavoriteDto),
    controller.favorite,
  );
  return router;
}
