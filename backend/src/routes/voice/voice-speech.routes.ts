import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateBody, validateQuery } from '#app/middleware/validate.middleware.js';
import type { VoiceSpeechController } from '#app/controllers/voice/voice-speech.controller.js';
import { GenerationsQueryDto, UsageQueryDto } from '#app/dto/voice/generation.dto.js';
import { PreviewDto, SpeechDto } from '#app/dto/voice/speech.dto.js';

/** Mounted at `/organizations/:organizationId/voice`. */
export function voiceSpeechRoutes(controller: VoiceSpeechController, { synthesisRateLimit, authenticate, requirePermissions, rateLimit }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.post(
    '/preview',
    synthesisRateLimit('voiceSpeech.preview'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateBody(PreviewDto),
    controller.preview,
  );
  router.post(
    '/preview/stream',
    synthesisRateLimit('voiceSpeech.previewStream'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateBody(PreviewDto),
    controller.previewStream,
  );
  router.post(
    ['/text-to-speech', '/tts'],
    synthesisRateLimit('voiceSpeech.textToSpeech'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId'),
    validateBody(SpeechDto),
    controller.textToSpeech,
  );
  router.post(
    '/stream',
    synthesisRateLimit('voiceSpeech.stream'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId'),
    validateBody(SpeechDto),
    controller.stream,
  );
  router.post(
    '/speech',
    synthesisRateLimit('voiceSpeech.speechJson'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateBody(SpeechDto),
    controller.speechJson,
  );
  router.get(
    '/generations',
    rateLimit('voiceSpeech.generations'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateQuery(GenerationsQueryDto),
    controller.generations,
  );
  router.get(
    '/generations/:generationId',
    rateLimit('voiceSpeech.generation'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId', 'generationId'),
    controller.generation,
  );
  router.get(
    '/generations/:generationId/audio',
    rateLimit('voiceSpeech.generationAudio'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId', 'generationId'),
    controller.generationAudio,
  );
  router.get(
    '/usage',
    rateLimit('voiceSpeech.usageSummary'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateQuery(UsageQueryDto),
    controller.usageSummary,
  );
  return router;
}
