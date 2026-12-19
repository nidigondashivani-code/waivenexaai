import { Router } from 'express';
import type { OAuthController } from '#app/controllers/auth/oauth.controller.js';
import type { RouteGuards } from '#app/middleware/index.js';

/** Mounted at `/auth/oauth`. */
export function oauthRoutes(controller: OAuthController, { rateLimit, authRateLimit, oauth }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/providers', rateLimit('oauth.providers'), controller.providers);
  router.get('/:provider', authRateLimit('oauth.start'), oauth.start);
  router.get('/:provider/callback', rateLimit('oauth.callback'), oauth.finish, controller.callback);
  return router;
}
