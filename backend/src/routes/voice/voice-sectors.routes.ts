import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateBody } from '#app/middleware/validate.middleware.js';
import type { VoiceSectorsController } from '#app/controllers/voice/voice-sectors.controller.js';
import { SetEnabledDto } from '#app/dto/voice/sector.dto.js';

/** Mounted at `/organizations/:organizationId/voice`. */
export function voiceSectorsRoutes(controller: VoiceSectorsController, { rateLimit, authenticate, requirePermissions, requireRoles }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/sectors',
    rateLimit('voiceSectors.list'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    controller.list,
  );
  for (const kind of ['agents', 'profiles', 'clones', 'knowledge'] as const) {
    router.patch(
      `/${kind}/:id/enabled`,
      rateLimit(`voiceSectors.${kind}.setEnabled`),
      authenticate,
      requireRoles('OWNER'),
      uuidParams('organizationId', 'id'),
      validateBody(SetEnabledDto),
      controller.setEnabled(kind),
    );
  }
  return router;
}
