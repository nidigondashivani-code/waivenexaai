import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateBody } from '#app/middleware/validate.middleware.js';
import type { VoiceAiController } from '#app/controllers/voice/voice-ai.controller.js';
import { AgentVoiceSettingsDto } from '#app/dto/voice/agent-voice.dto.js';
import { LibraryQueryDto } from '#app/dto/voice/library.dto.js';
import { SpeechDto } from '#app/dto/voice/speech.dto.js';

/** Mounted at `/organizations/:organizationId/voice`. */
export function voiceAiRoutes(controller: VoiceAiController, { synthesisRateLimit, authenticate, requirePermissions, rateLimit }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.post(
    '/generate',
    synthesisRateLimit('voiceAi.generate'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId'),
    validateBody(SpeechDto),
    controller.generate,
  );
  router.post(
    '/list',
    rateLimit('voiceAi.list'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateBody(LibraryQueryDto),
    controller.list,
  );
  router.post(
    '/settings',
    rateLimit('voiceAi.settings'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId'),
    validateBody(AgentVoiceSettingsDto),
    controller.settings,
  );
  router.get('/brain', rateLimit('voiceAi.brainStatus'), authenticate, requirePermissions('voice:read'), controller.brainStatus);
  return router;
}
