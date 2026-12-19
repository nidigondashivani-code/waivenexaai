import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery } from '#app/middleware/validate.middleware.js';
import type { ActivityController } from '#app/controllers/activity/activity.controller.js';
import { ActivityFilterDto } from '#app/dto/activity/activity.dto.js';

/** Mounted at `/organizations/:organizationId/activity`. */
export function activityRoutes(controller: ActivityController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/',
    rateLimit('activity.list'),
    authenticate,
    requirePermissions('activity:read'),
    uuidParams('organizationId'),
    validateQuery(ActivityFilterDto),
    controller.list,
  );
  router.get('/facets', rateLimit('activity.facets'), authenticate, requirePermissions('activity:read'), controller.facets);
  router.get(
    '/export',
    rateLimit('activity.export'),
    authenticate,
    requirePermissions('activity:export'),
    uuidParams('organizationId'),
    validateQuery(ActivityFilterDto),
    controller.export,
  );
  router.get(
    '/:activityId',
    rateLimit('activity.get'),
    authenticate,
    requirePermissions('activity:read'),
    uuidParams('organizationId', 'activityId'),
    controller.get,
  );
  return router;
}
