import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import type { VoiceGatewayController } from '#app/controllers/voice-gateway/voice-gateway.controller.js';

/** Mounted at `/voice/gateway`. */
export function voiceGatewayRoutes(controller: VoiceGatewayController, { rateLimit, authenticate, requirePermissions, checkCredits }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(['/:providerKey', '/:providerKey/*path'], rateLimit('voiceGateway.get'), authenticate, requirePermissions('voice:create'), controller.get);
  router.post(['/:providerKey', '/:providerKey/*path'], rateLimit('voiceGateway.post'), authenticate, requirePermissions('voice:create'), checkCredits(1), controller.post);
  router.delete(['/:providerKey', '/:providerKey/*path'], rateLimit('voiceGateway.delete'), authenticate, requirePermissions('voice:create'), controller.delete);
  return router;
}
