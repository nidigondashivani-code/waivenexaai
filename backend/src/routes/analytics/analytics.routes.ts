import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery } from '#app/middleware/validate.middleware.js';
import type { AnalyticsController } from '#app/controllers/analytics/analytics.controller.js';
import { AnalyticsQueryDto } from '#app/dto/analytics/analytics.dto.js';

/** Mounted at `/organizations/:organizationId/analytics`. */
export function analyticsRoutes(controller: AnalyticsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  const org = uuidParams('organizationId');
  router.get('/overview', rateLimit('analytics.overview'), authenticate, requirePermissions('analytics:organization'), org, validateQuery(AnalyticsQueryDto), controller.overview);
  router.get('/me', rateLimit('analytics.me'), authenticate, requirePermissions('analytics:read'), org, validateQuery(AnalyticsQueryDto), controller.me);
  return router;
}
