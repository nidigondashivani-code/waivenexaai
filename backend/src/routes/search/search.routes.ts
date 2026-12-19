import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery } from '#app/middleware/validate.middleware.js';
import type { SearchController } from '#app/controllers/search/search.controller.js';
import { SearchQueryDto } from '#app/dto/search/search.dto.js';

/** Mounted at `/organizations/:organizationId/search`. */
export function searchRoutes(controller: SearchController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/',
    rateLimit('search.run'),
    authenticate,
    requirePermissions('org:read'),
    uuidParams('organizationId'),
    validateQuery(SearchQueryDto),
    controller.run,
  );
  return router;
}
