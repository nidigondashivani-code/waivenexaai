import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams } from '#app/middleware/validate.middleware.js';
import type { DashboardController } from '#app/controllers/dashboard/dashboard.controller.js';

/** Mounted at `/organizations/:organizationId/dashboard`. */
export function dashboardRoutes(controller: DashboardController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/overview',
    rateLimit('dashboard.overview'),
    authenticate,
    requirePermissions('org:read'),
    uuidParams('organizationId'),
    controller.overview,
  );
  return router;
}
