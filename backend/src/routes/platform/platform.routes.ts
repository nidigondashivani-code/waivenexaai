import { type RequestHandler, Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateBody, validateFields, validateQuery } from '#app/middleware/validate.middleware.js';
import { loginRules } from '#app/validators/auth/auth.validators.js';
import { currentUser } from '#app/helpers/request.js';
import type { AuthController } from '#app/controllers/auth/auth.controller.js';
import type { PlatformController } from '#app/controllers/platform/platform.controller.js';
import type { PlatformService } from '#app/services/platform/platform.service.js';
import {
  GrantCreditsDto, ListPlatformOrganizationsQueryDto, PlatformAuditQueryDto, SuspendOrganizationDto, UpdatePlanDto, UpdatePlatformSettingsDto,
} from '#app/dto/platform/platform.dto.js';

/**
 * Mounted at `/platform`: the GAVOX AI administrators' API. Every route except sign-in requires a
 * signed-in platform administrator (a person, never an API key); the role is read from the database
 * on each request, so taking it away works immediately.
 */
export function platformRoutes(c: PlatformController, auth: AuthController, platform: PlatformService, { rateLimit, authRateLimit, authenticate }: RouteGuards): Router {
  const router = Router();
  const admin: RequestHandler = async (req, _res, next) => {
    await platform.assertAdmin(currentUser(req).id);
    next();
  };
  const adminsOnly: RequestHandler = async (req, _res, next) => {
    await platform.assertAdminEmail((req.body as { email?: unknown } | undefined)?.email);
    next();
  };
  const org = uuidParams('organizationId');

  // Same sign-in as everyone (password, lockout, 2FA through /auth/login/mfa), for administrators only, without a persistent refresh cookie.
  router.post('/auth/login', authRateLimit('platform.login'), validateFields(loginRules), adminsOnly, auth.platformLogin);

  router.get('/overview', rateLimit('platform.overview'), authenticate, admin, c.overview);
  router.get('/organizations', rateLimit('platform.organizations'), authenticate, admin, validateQuery(ListPlatformOrganizationsQueryDto), c.organizations);
  router.get('/organizations/:organizationId', rateLimit('platform.organization'), authenticate, admin, org, c.organization);
  router.post('/organizations/:organizationId/suspend', rateLimit('platform.suspend'), authenticate, admin, org, validateBody(SuspendOrganizationDto), c.suspend);
  router.post('/organizations/:organizationId/reactivate', rateLimit('platform.reactivate'), authenticate, admin, org, c.reactivate);
  router.post('/organizations/:organizationId/credits', rateLimit('platform.grantCredits'), authenticate, admin, org, validateBody(GrantCreditsDto), c.grantCredits);
  router.get('/plans', rateLimit('platform.plans'), authenticate, admin, c.plans);
  router.patch('/plans/:planKey', rateLimit('platform.updatePlan'), authenticate, admin, validateBody(UpdatePlanDto), c.updatePlan);
  router.get('/audit-logs', rateLimit('platform.auditLogs'), authenticate, admin, validateQuery(PlatformAuditQueryDto), c.auditLogs);
  router.get('/settings', rateLimit('platform.settings'), authenticate, admin, c.settings);
  router.put('/settings', rateLimit('platform.updateSettings'), authenticate, admin, validateBody(UpdatePlatformSettingsDto), c.updateSettings);
  return router;
}
