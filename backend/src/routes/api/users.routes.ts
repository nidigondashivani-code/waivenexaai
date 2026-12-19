import { Router } from 'express';
import type { UsersApiController } from '#app/controllers/api/users-api.controller.js';
import type { RouteGuards } from '#app/middleware/index.js';
import { requireUser, validateFields } from '#app/middleware/validate.middleware.js';
import { updateProfileRules } from '#app/validators/users/profile.validators.js';

/** Mounted at `/api/users`. */
export function usersApiRoutes(controller: UsersApiController, { rateLimit, authenticate }: RouteGuards): Router {
  const router = Router();
  router.get('/me', rateLimit('profile.get'), authenticate, requireUser, controller.get);
  router.put('/me', rateLimit('profile.update'), authenticate, requireUser, validateFields(updateProfileRules), controller.update);
  return router;
}
