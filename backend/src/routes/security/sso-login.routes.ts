import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import type { SsoLoginController } from '#app/controllers/security/sso-login.controller.js';

/** Mounted at `/sso`. */
export function ssoLoginRoutes(controller: SsoLoginController, { authRateLimit }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/:slug/start', authRateLimit('ssoLogin.start'), controller.start);
  router.get('/callback', authRateLimit('ssoLogin.callback'), controller.callback);
  return router;
}
