import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uploadFile } from '#app/middleware/upload.middleware.js';
import { uuidParams, validateQuery } from '#app/middleware/validate.middleware.js';
import type { VoicePresetsController } from '#app/controllers/voice/voice-presets.controller.js';
import { VoiceListQueryDto } from '#app/dto/voice/list.dto.js';

const AUDIO_UPLOAD = uploadFile('audio', { limits: { fileSize: 25 * 1024 * 1024 } });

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
  router.get('/changer/presets/:id/export', rateLimit('voicePresets.list'), authenticate, requirePermissions('voice:read'), uuidParams('organizationId', 'id'), controller.exportPreset);
  router.post('/changer/presets/import', rateLimit('voicePresets.create'), authenticate, requirePermissions('voice:create'), uuidParams('organizationId'), controller.importPreset);
  router.post('/changer/audio', rateLimit('voicePresets.create'), authenticate, requirePermissions('voice:create'), uuidParams('organizationId'), AUDIO_UPLOAD, controller.uploadAudio);
  router.post('/changer/analyze', rateLimit('voicePresets.list'), authenticate, requirePermissions('voice:read'), uuidParams('organizationId'), controller.analyzeAudio);
  router.post('/changer/preview', rateLimit('voicePresets.create'), authenticate, requirePermissions('voice:create'), uuidParams('organizationId'), controller.generatePreview);
  router.post('/changer/test-conversation', rateLimit('voicePresets.create'), authenticate, requirePermissions('voice:create'), uuidParams('organizationId'), controller.testConversation);
  router.get('/changer/agents', rateLimit('voicePresets.list'), authenticate, requirePermissions('voice:read'), uuidParams('organizationId'), controller.listAgents);
  router.post('/changer/presets/:id/assign', rateLimit('voicePresets.edit'), authenticate, requirePermissions('voice:create'), uuidParams('organizationId', 'id'), controller.assignPreset);
  router.delete('/changer/agents/:agentId/preset', rateLimit('voicePresets.edit'), authenticate, requirePermissions('voice:create'), uuidParams('organizationId', 'agentId'), controller.unassignAgent);
  router.get('/changer/activity', rateLimit('voicePresets.list'), authenticate, requirePermissions('voice:read'), uuidParams('organizationId'), controller.activity);
  return router;
}
