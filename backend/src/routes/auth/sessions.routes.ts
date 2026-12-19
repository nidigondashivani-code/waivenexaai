import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { requireUser, uuidParams } from '#app/middleware/validate.middleware.js';
import type { SessionsController } from '#app/controllers/auth/sessions.controller.js';

/** Mounted at `/auth/sessions`. */
export function sessionsRoutes(controller: SessionsController, { rateLimit, authenticate }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/', rateLimit('sessions.list'), authenticate, requireUser, controller.list);
  router.post('/revoke-others', rateLimit('sessions.revokeOthers'), authenticate, requireUser, controller.revokeOthers);
  router.delete('/:id', rateLimit('sessions.revoke'), authenticate, requireUser, uuidParams('id'), controller.revoke);
  return router;
}
