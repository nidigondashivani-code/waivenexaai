import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery, validateBody } from '#app/middleware/validate.middleware.js';
import type { VoiceAgentsController } from '#app/controllers/voice/voice-agents.controller.js';
import { AgentListQueryDto, AgentRespondDto, AgentVoiceConfigDto, AgentVoiceTestDto } from '#app/dto/voice/agent-voice.dto.js';
import { AgentPreviewDto, AgentSpeechDto } from '#app/dto/voice/speech.dto.js';

/** Mounted at `/organizations/:organizationId/voice/agents`. */
export function voiceAgentsRoutes(controller: VoiceAgentsController, { rateLimit, authenticate, requirePermissions, synthesisRateLimit, llmRateLimit }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/',
    rateLimit('voiceAgents.list'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateQuery(AgentListQueryDto),
    controller.list,
  );
  router.get('/models', rateLimit('voiceAgents.models'), authenticate, requirePermissions('voice:create'),
    uuidParams('organizationId'), controller.listModels);
  router.get('/summary', rateLimit('voiceAgents.list'), authenticate, requirePermissions('voice:read'),
    uuidParams('organizationId'), controller.summary);
  router.get('/options', rateLimit('voiceAgents.list'), authenticate, requirePermissions('voice:read'),
    uuidParams('organizationId'), validateQuery(AgentListQueryDto), controller.options);
  router.post(
    '/',
    rateLimit('voiceAgents.create'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId'),
    controller.create,
  );
  router.patch(
    '/:agentId',
    rateLimit('voiceAgents.update'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'agentId'),
    controller.update,
  );
  router.post(
    '/:agentId/test',
    rateLimit('voiceAgents.simulate'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'agentId'),
    controller.simulate,
  );
  router.get(
    '/:agentId/readiness',
    rateLimit('voiceAgents.readiness'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId', 'agentId'),
    controller.readiness,
  );
  router.post(
    '/:agentId/duplicate',
    rateLimit('voiceAgents.duplicate'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'agentId'),
    controller.duplicate,
  );
  router.post(
    '/:agentId/publish',
    rateLimit('voiceAgents.publish'),
    authenticate,
    requirePermissions('voice:publish'),
    uuidParams('organizationId', 'agentId'),
    controller.publish,
  );
  router.post(
    '/:agentId/pause',
    rateLimit('voiceAgents.pause'),
    authenticate,
    requirePermissions('voice:publish'),
    uuidParams('organizationId', 'agentId'),
    controller.pause,
  );
  router.delete(
    '/:agentId',
    rateLimit('voiceAgents.remove'),
    authenticate,
    requirePermissions('voice:delete'),
    uuidParams('organizationId', 'agentId'),
    controller.remove,
  );
  router.get(
    '/:agentId',
    rateLimit('voiceAgents.getAgent'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId', 'agentId'),
    controller.getAgent,
  );
  router.get(
    '/:agentId/voice',
    rateLimit('voiceAgents.get'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId', 'agentId'),
    controller.get,
  );
  router.put(
    '/:agentId/voice',
    rateLimit('voiceAgents.set'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'agentId'),
    validateBody(AgentVoiceConfigDto),
    controller.set,
  );
  router.post(
    '/:agentId/voice/preview',
    synthesisRateLimit('voiceAgents.preview'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId', 'agentId'),
    validateBody(AgentPreviewDto),
    controller.preview,
  );
  router.post(
    '/:agentId/voice/test',
    synthesisRateLimit('voiceAgents.test'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'agentId'),
    validateBody(AgentVoiceTestDto),
    controller.test,
  );
  router.post(
    '/:agentId/respond',
    llmRateLimit('voiceAgents.respond'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'agentId'),
    validateBody(AgentRespondDto),
    controller.respond,
  );
  router.post(
    '/:agentId/respond/stream',
    llmRateLimit('voiceAgents.respondStream'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'agentId'),
    validateBody(AgentRespondDto),
    controller.respondStream,
  );
  router.post(
    '/:agentId/speech',
    synthesisRateLimit('voiceAgents.generate'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'agentId'),
    validateBody(AgentSpeechDto),
    controller.generate,
  );
  router.post(
    '/:agentId/speech/stream',
    synthesisRateLimit('voiceAgents.stream'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'agentId'),
    validateBody(AgentSpeechDto),
    controller.stream,
  );
  router.post('/:agentId/live', rateLimit('voiceAgents.live'), authenticate, requirePermissions('voice:create'),
    uuidParams('organizationId', 'agentId'), controller.startPreview);
  router.post('/:agentId/live/:sessionId', llmRateLimit('voiceAgents.liveTurn'), synthesisRateLimit('voiceAgents.liveSpeech'),
    authenticate, requirePermissions('voice:create'), uuidParams('organizationId', 'agentId', 'sessionId'),
    validateBody(AgentRespondDto), controller.previewTurn);
  router.post('/:agentId/live/:sessionId/transcript', synthesisRateLimit('voiceAgents.transcript'), authenticate,
    requirePermissions('voice:create'), uuidParams('organizationId', 'agentId', 'sessionId'), controller.transcript);
  router.delete('/:agentId/live/:sessionId', rateLimit('voiceAgents.endLive'), authenticate, requirePermissions('voice:create'),
    uuidParams('organizationId', 'agentId', 'sessionId'), controller.endPreview);
  return router;
}
