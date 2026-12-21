import { type RequestHandler, Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery } from '#app/middleware/validate.middleware.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';
import { currentUser } from '#app/helpers/request.js';
import type { PlatformService } from '#app/services/platform/platform.service.js';
import type { SuperAdminController } from '#app/controllers/platform/super-admin.controller.js';

/**
 * Mounted at `/admin` (Super Admin Panel API).
 * Every endpoint requires JWT authentication + `SUPER_ADMIN` platform role.
 */
export function superAdminRoutes(c: SuperAdminController, platform: PlatformService, { rateLimit, authenticate }: RouteGuards): Router {
  const router = Router();
  const requireSuperAdmin: RequestHandler = async (req, _res, next) => {
    await platform.assertAdmin(currentUser(req).id);
    next();
  };
  const guard = [authenticate, requireSuperAdmin];

  router.get('/dashboard', rateLimit('platform.overview'), ...guard, c.dashboard);

  router.get('/organizations', rateLimit('platform.organizations'), ...guard, validateQuery(PaginationQueryDto), c.organizations);
  router.get('/organizations/:id', rateLimit('platform.organization'), ...guard, uuidParams('id'), c.organization);
  router.put('/organizations/:id/status', rateLimit('platform.suspend'), ...guard, uuidParams('id'), c.updateOrganizationStatus);
  router.post('/organizations/:id/credits', rateLimit('platform.grantCredits'), ...guard, uuidParams('id'), c.addOrganizationCredits);
  router.put('/organizations/:id/plan', rateLimit('platform.updatePlan'), ...guard, uuidParams('id'), c.changeOrganizationPlan);

  router.get('/users', rateLimit('platform.organizations'), ...guard, validateQuery(PaginationQueryDto), c.users);
  router.put('/users/:id/status', rateLimit('platform.suspend'), ...guard, uuidParams('id'), c.updateUserStatus);

  router.get('/subscriptions', rateLimit('platform.plans'), ...guard, validateQuery(PaginationQueryDto), c.subscriptions);

  router.get('/plans', rateLimit('platform.plans'), ...guard, c.plans);
  router.post('/plans', rateLimit('platform.updatePlan'), ...guard, c.createPlan);
  router.put('/plans/:id', rateLimit('platform.updatePlan'), ...guard, c.updatePlan);

  router.get('/credits', rateLimit('platform.overview'), ...guard, validateQuery(PaginationQueryDto), c.credits);
  router.post('/credits/add', rateLimit('platform.grantCredits'), ...guard, c.addCredits);

  router.get('/analytics', rateLimit('platform.overview'), ...guard, c.analytics);
  router.get('/features', rateLimit('platform.plans'), ...guard, c.features);
  router.put('/features/:key', rateLimit('platform.updatePlan'), ...guard, c.updateFeature);

  router.get('/audit-logs', rateLimit('platform.auditLogs'), ...guard, validateQuery(PaginationQueryDto), c.auditLogs);
  router.get('/settings', rateLimit('platform.settings'), ...guard, c.settings);
  router.put('/settings', rateLimit('platform.updateSettings'), ...guard, c.updateSettings);

  return router;
}
