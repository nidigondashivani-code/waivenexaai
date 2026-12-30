import { type RequestHandler, Router } from 'express';
import { leadsRoutes, tasksRoutes } from '#app/routes/leads/leads.routes.js';
import { LeadsController } from '#app/controllers/leads/leads.controller.js';
import { creditsRoutes, topLevelCreditsRoutes } from '#app/routes/credits/credits.routes.js';
import { CreditsController } from '#app/controllers/credits/credits.controller.js';
import { SubscriptionController } from '#app/controllers/billing/subscription.controller.js';
import { plansRoutes, razorpayWebhookRoutes, subscriptionRoutes } from '#app/routes/billing/subscription.routes.js';
import { analyticsRoutes } from '#app/routes/analytics/analytics.routes.js';
import { AnalyticsController } from '#app/controllers/analytics/analytics.controller.js';
import { platformRoutes } from '#app/routes/platform/platform.routes.js';
import { PlatformController } from '#app/controllers/platform/platform.controller.js';
import { superAdminRoutes } from '#app/routes/platform/super-admin.routes.js';
import { SuperAdminController } from '#app/controllers/platform/super-admin.controller.js';
import { AuthController } from '#app/controllers/auth/auth.controller.js';
import type { Container } from '#app/container/index.js';
import { ENVELOPE_PREFIX } from '#app/constants/api.js';
import { AuthApiController } from '#app/controllers/api/auth-api.controller.js';
import { OrganizationsApiController } from '#app/controllers/api/organizations-api.controller.js';
import { UsersApiController } from '#app/controllers/api/users-api.controller.js';
import type { RouteGuards } from '#app/middleware/index.js';
import type { MountedRoutes } from '#app/routes/index.js';
import { RefreshCookieService } from '#app/services/auth/refresh-cookie.service.js';
import { authApiRoutes } from './auth.routes.js';
import { organizationsApiRoutes } from './organizations.routes.js';
import { usersApiRoutes } from './users.routes.js';
import { WebsiteCmsController } from '#app/controllers/platform/website-cms.controller.js';
import { websiteCmsRoutes, publicWebsiteRoutes } from '#app/routes/platform/website-cms.routes.js';

const MESSAGES: Record<string, string> = { POST: 'Created successfully', PATCH: 'Updated successfully', PUT: 'Updated successfully', DELETE: 'Deleted successfully' };

/**
 * Serves a /api/v1 router in the `{ success, message, data }` format: successful JSON bodies are
 * wrapped, errors are already shaped by the error handler for every /api path.
 */
function enveloped(router: Router): Router {
  const wrap: RequestHandler = (req, res, next) => {
    const json = res.json.bind(res);
    res.json = (body: unknown) =>
      res.statusCode < 400 ? json({ success: true, message: MESSAGES[req.method] ?? 'Operation successful', data: body ?? null }) : json(body);
    next();
  };
  return Router({ mergeParams: true }).use(wrap, router);
}

/** The /api endpoints: accounts and organizations in the `{ success, message, data }` format. */
export function envelopeRoutes({ config, services: s }: Container, guards: RouteGuards): MountedRoutes[] {
  const cookie = new RefreshCookieService(config, ENVELOPE_PREFIX);
  const auth = new AuthApiController(s.authService, s.organizationSignupService, s.signupGuardService, s.passwordResetService, cookie);
  const organizations = new OrganizationsApiController(s.organizationsService, s.organizationProfileService);
  const leads = new LeadsController(s.leadsService);
  const subscriptionController = new SubscriptionController(s.subscriptionService, s.stripeSubscriptionService);
  const creditsController = new CreditsController(s.creditService);
  return [
    { path: '/auth', router: authApiRoutes(auth, guards) },
    { path: '/organizations', router: organizationsApiRoutes(organizations, guards) },
    { path: '/users', router: usersApiRoutes(new UsersApiController(s.profileService), guards) },
    { path: '/plans', router: enveloped(plansRoutes(subscriptionController, guards)) },
    { path: '/subscription', router: enveloped(subscriptionRoutes(subscriptionController, guards)) },
    { path: '/credits', router: enveloped(topLevelCreditsRoutes(creditsController, guards)) },
    { path: '/webhooks', router: razorpayWebhookRoutes(subscriptionController, guards) },
    // The CRM, credits, analytics and platform modules: the same routers as /api/v1, answered in the envelope.
    { path: '/organizations/:organizationId/leads', router: enveloped(leadsRoutes(leads, guards)) },
    { path: '/organizations/:organizationId/tasks', router: enveloped(tasksRoutes(leads, guards)) },
    { path: '/organizations/:organizationId/credits', router: enveloped(creditsRoutes(new CreditsController(s.creditService), guards)) },
    { path: '/organizations/:organizationId/analytics', router: enveloped(analyticsRoutes(new AnalyticsController(s.analyticsService), guards)) },
    {
      path: '/platform',
      router: enveloped(platformRoutes(new PlatformController(s.platformService), new AuthController(s.authService, s.signupGuardService, s.passwordResetService, cookie), s.platformService, guards)),
    },
    {
      path: '/admin',
      router: enveloped(superAdminRoutes(new SuperAdminController(s.superAdminService, s.platformService, s.llmService.models), guards)),
    },
    { path: '/admin/website', router: enveloped(websiteCmsRoutes(new WebsiteCmsController(s.websiteCmsService), s.platformService, guards)) },
    { path: '/website', router: enveloped(publicWebsiteRoutes(new WebsiteCmsController(s.websiteCmsService), guards)) },
  ];
}
