import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import type { VoiceGatewayController } from '#app/controllers/voice-gateway/voice-gateway.controller.js';

/** Mounted at `/voice/gateway`. */
export function voiceGatewayRoutes(controller: VoiceGatewayController, { rateLimit }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(['/:providerKey', '/:providerKey/*path'], rateLimit('voiceGateway.get'), controller.get);
  router.post(['/:providerKey', '/:providerKey/*path'], rateLimit('voiceGateway.post'), controller.post);
  router.delete(['/:providerKey', '/:providerKey/*path'], rateLimit('voiceGateway.delete'), controller.delete);
  return router;
}
