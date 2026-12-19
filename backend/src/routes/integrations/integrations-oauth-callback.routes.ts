import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import type { IntegrationsOAuthCallbackController } from '#app/controllers/integrations/integrations.controller.js';

/** Mounted at `/integrations/oauth`. */
export function integrationsOAuthCallbackRoutes(controller: IntegrationsOAuthCallbackController, { rateLimit }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/:provider/callback', rateLimit('integrationsOAuthCallback.callback'), controller.callback);
  return router;
}
