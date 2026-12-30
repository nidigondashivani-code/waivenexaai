import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery } from '#app/middleware/validate.middleware.js';
import type { VoiceHistoryController } from '#app/controllers/voice/voice-history.controller.js';
import { ConversationQueryDto, HistoryQueryDto } from '#app/dto/voice/call-query.dto.js';

/** Mounted at `/organizations/:organizationId/voice`. */
export function voiceHistoryRoutes(controller: VoiceHistoryController, { rateLimit, authenticate, requirePermissions, llmRateLimit }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.post('/conversations/:id/analyze', llmRateLimit('voiceHistory.analyze'), authenticate,
    requirePermissions('voice:read'), requirePermissions('voice:create'), uuidParams('organizationId','id'), controller.analyze);
  router.get(
    '/conversations',
    rateLimit('voiceHistory.sessions'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateQuery(ConversationQueryDto),
    controller.sessions,
  );
  router.get(
    '/conversations/:id',
    rateLimit('voiceHistory.session'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId', 'id'),
    controller.session,
  );
  router.get(
    '/conversations/:id/transcript',
    rateLimit('voiceHistory.transcript'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId', 'id'),
    controller.transcript,
  );
  router.get(
    '/recordings',
    rateLimit('voiceHistory.recordings'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateQuery(HistoryQueryDto),
    controller.recordings,
  );
  router.get(
    '/recordings/summary',
    rateLimit('voiceHistory.summary'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    controller.summary,
  );
  router.get(
    '/recordings/:id/transcript',
    rateLimit('voiceHistory.download'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId', 'id'),
    controller.download,
  );
  router.delete(
    '/recordings/:id',
    rateLimit('voiceHistory.remove'),
    authenticate,
    requirePermissions('voice:delete'),
    uuidParams('organizationId', 'id'),
    controller.remove,
  );
  return router;
}
