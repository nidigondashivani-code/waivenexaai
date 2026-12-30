import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uploadFile } from '#app/middleware/upload.middleware.js';
import { uuidParams } from '#app/middleware/validate.middleware.js';
import type { UnifiedVoiceController } from '#app/controllers/voice/unified-voice.controller.js';

const AUDIO_UPLOAD = uploadFile('audio', { limits: { fileSize: 25 * 1024 * 1024 } });

/** Mounted at `/organizations/:organizationId/voices` and `/voices`. */
export function unifiedVoiceRoutes(c: UnifiedVoiceController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });

  router.post('/upload', rateLimit('voicePresets.create'), authenticate, requirePermissions('voice:read'), AUDIO_UPLOAD, c.upload);
  router.post('/record', rateLimit('voicePresets.create'), authenticate, requirePermissions('voice:read'), AUDIO_UPLOAD, c.record);
  router.get(['/', '/library'], rateLimit('voiceLibrary.list'), authenticate, requirePermissions('voice:read'), c.list);
  router.get('/activity', rateLimit('voiceLibrary.list'), authenticate, requirePermissions('voice:read'), c.activity);
  router.get('/:id', rateLimit('voiceLibrary.get'), authenticate, requirePermissions('voice:read'), uuidParams('id'), c.get);
  router.get('/:id/audio', rateLimit('voiceLibrary.get'), authenticate, requirePermissions('voice:read'), uuidParams('id'), c.streamAudio);
  router.put('/:id', rateLimit('voicePresets.edit'), authenticate, requirePermissions('voice:read'), uuidParams('id'), c.update);
  router.delete('/:id', rateLimit('voicePresets.remove'), authenticate, requirePermissions('voice:read'), uuidParams('id'), c.remove);
  router.post('/:id/clone', rateLimit('voiceClones.create'), authenticate, requirePermissions('voice:read'), uuidParams('id'), c.clone);
  router.post('/:id/assign-agent', rateLimit('voicePresets.edit'), authenticate, requirePermissions('voice:read'), uuidParams('id'), c.assignAgent);

  return router;
}
