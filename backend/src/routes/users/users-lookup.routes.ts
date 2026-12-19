import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams } from '#app/middleware/validate.middleware.js';
import type { UsersLookupController } from '#app/controllers/users/users-lookup.controller.js';

/** Mounted at `/organizations/:organizationId/users/lookup`. */
export function usersLookupRoutes(controller: UsersLookupController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/', rateLimit('usersLookup.lookup'), authenticate, requirePermissions('member:read'), uuidParams('organizationId'), controller.lookup);
  return router;
}
