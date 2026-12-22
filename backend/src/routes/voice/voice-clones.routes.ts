import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery, validateBody } from '#app/middleware/validate.middleware.js';
import { uploadFiles } from '#app/middleware/upload.middleware.js';
import type { VoiceClonesController } from '#app/controllers/voice/voice-clones.controller.js';
import { CloneListQueryDto, ClonePreviewDto, CreateCloneDto, RetryCloneDto, UpdateCloneDto } from '#app/dto/voice/clone.dto.js';
import { CLONE_LIMITS } from '#app/services/voice/voice-clones.service.js';

/** Samples stay in memory (never written to disk) and go straight to the provider. */
const SAMPLES = uploadFiles('files', CLONE_LIMITS.maxFiles, {
  limits: { fileSize: CLONE_LIMITS.maxFileBytes, files: CLONE_LIMITS.maxFiles, fields: 30, fieldSize: 64 * 1024 },
});

/** Mounted at `/organizations/:organizationId/voice`. */
export function voiceClonesRoutes(controller: VoiceClonesController, { rateLimit, authenticate, requirePermissions, requireFeature, synthesisRateLimit }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    ['/clones/capabilities', '/cloning/capabilities'],
    rateLimit('voiceClones.capabilities'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    controller.capabilities,
  );
  router.get(
    ['/clones', '/cloning'],
    rateLimit('voiceClones.list'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateQuery(CloneListQueryDto),
    controller.list,
  );
  router.post(
    ['/clones', '/cloning', '/clone'],
    rateLimit('voiceClones.create'),
    authenticate,
    requirePermissions('voice:clone'),
    requireFeature('voiceCloning'),
    uuidParams('organizationId'),
    SAMPLES,
    validateBody(CreateCloneDto),
    controller.create,
  );
  router.get(
    ['/clones/:cloneId', '/cloning/:cloneId'],
    rateLimit('voiceClones.get'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId', 'cloneId'),
    controller.get,
  );
  router.patch(
    ['/clones/:cloneId', '/cloning/:cloneId'],
    rateLimit('voiceClones.update'),
    authenticate,
    requirePermissions('voice:clone'),
    uuidParams('organizationId', 'cloneId'),
    validateBody(UpdateCloneDto),
    controller.update,
  );
  router.post(
    ['/clones/:cloneId/retry', '/cloning/:cloneId/retry'],
    rateLimit('voiceClones.retry'),
    authenticate,
    requirePermissions('voice:clone'),
    uuidParams('organizationId', 'cloneId'),
    SAMPLES,
    validateBody(RetryCloneDto),
    controller.retry,
  );
  router.post(
    ['/clones/:cloneId/preview', '/cloning/:cloneId/preview'],
    synthesisRateLimit('voiceClones.preview'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId', 'cloneId'),
    validateBody(ClonePreviewDto),
    controller.preview,
  );
  router.delete(
    ['/clones/:cloneId', '/cloning/:cloneId'],
    rateLimit('voiceClones.remove'),
    authenticate,
    requirePermissions('voice:clone'),
    uuidParams('organizationId', 'cloneId'),
    controller.remove,
  );
  return router;
}
