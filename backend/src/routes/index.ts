import { supportRoutes } from './support/support.routes.js';
import { catalog, exchangeRates, pricingSchema } from '../services/billing/display-pricing.js';
import { currentUser } from '#app/helpers/request.js';
import { BadRequestException, ConflictException, ForbiddenException } from '#app/utils/http-exceptions.js';
import { Router } from 'express';
import type { Container } from '#app/container/index.js';
import type { RouteGuards } from '#app/middleware/index.js';
import { HealthController } from '#app/controllers/health/health.controller.js';
import { healthRoutes } from './health/health.routes.js';
import { AuthController } from '#app/controllers/auth/auth.controller.js';
import { authRoutes } from './auth/auth.routes.js';
import { SessionsController } from '#app/controllers/auth/sessions.controller.js';
import { sessionsRoutes } from './auth/sessions.routes.js';
import { OAuthController } from '#app/controllers/auth/oauth.controller.js';
import { oauthRoutes } from './auth/oauth.routes.js';
import { AccountSecurityController } from '#app/controllers/auth/account-security.controller.js';
import { accountSecurityRoutes } from './auth/account-security.routes.js';
import { OrganizationsController } from '#app/controllers/organizations/organizations.controller.js';
import { organizationsRoutes } from './organizations/organizations.routes.js';
import { WorkspacesController } from '#app/controllers/workspaces/workspaces.controller.js';
import { workspacesRoutes } from './workspaces/workspaces.routes.js';
import { OrganizationManagementController } from '#app/controllers/organization-management/organization-management.controller.js';
import { organizationManagementRoutes } from './organization-management/organization-management.routes.js';
import { ReferenceDataController } from '#app/controllers/organization-management/reference-data.controller.js';
import { referenceDataRoutes } from './organization-management/reference-data.routes.js';
import { LocationsController } from '#app/controllers/locations/locations.controller.js';
import { locationsRoutes } from './locations/locations.routes.js';
import { UsersLookupController } from '#app/controllers/users/users-lookup.controller.js';
import { usersLookupRoutes } from './users/users-lookup.routes.js';
import { UsersController } from '#app/controllers/users/users.controller.js';
import { usersRoutes } from './users/users.routes.js';
import { InvitationsController } from '#app/controllers/users/invitations.controller.js';
import { invitationsRoutes } from './users/invitations.routes.js';
import { DepartmentsController } from '#app/controllers/departments/departments.controller.js';
import { departmentsRoutes } from './departments/departments.routes.js';
import { TeamsController } from '#app/controllers/teams/teams.controller.js';
import { teamsRoutes } from './teams/teams.routes.js';
import { RolesController } from '#app/controllers/roles/roles.controller.js';
import { rolesRoutes } from './roles/roles.routes.js';
import { PermissionsController } from '#app/controllers/permissions/permissions.controller.js';
import { permissionsRoutes } from './permissions/permissions.routes.js';
import { ApiKeysController } from '#app/controllers/api-keys/apikeys.controller.js';
import { apiKeysRoutes } from './api-keys/api-keys.routes.js';
import { WebhooksController } from '#app/controllers/webhooks/webhooks.controller.js';
import { webhooksRoutes } from './webhooks/webhooks.routes.js';
import { IntegrationsController } from '#app/controllers/integrations/integrations.controller.js';
import { integrationsRoutes } from './integrations/integrations.routes.js';
import { IntegrationsOAuthCallbackController } from '#app/controllers/integrations/integrations.controller.js';
import { integrationsOAuthCallbackRoutes } from './integrations/integrations-oauth-callback.routes.js';
import { NotificationsController } from '#app/controllers/notifications/notifications.controller.js';
import { notificationsRoutes } from './notifications/notifications.routes.js';
import { ActivityController } from '#app/controllers/activity/activity.controller.js';
import { activityRoutes } from './activity/activity.routes.js';
import { AuditController } from '#app/controllers/audit/audit.controller.js';
import { auditRoutes } from './audit/audit.routes.js';
import { StorageController } from '#app/controllers/storage/storage.controller.js';
import { storageRoutes } from './storage/storage.routes.js';
import { BillingController } from '#app/controllers/billing/billing.controller.js';
import { SubscriptionController } from '#app/controllers/billing/subscription.controller.js';
import { billingRoutes } from './billing/billing.routes.js';
import { plansRoutes, razorpayWebhookRoutes, subscriptionRoutes } from './billing/subscription.routes.js';
import { SecurityController } from '#app/controllers/security/security.controller.js';
import { securityRoutes } from './security/security.routes.js';
import { SsoLoginController } from '#app/controllers/security/sso-login.controller.js';
import { ssoLoginRoutes } from './security/sso-login.routes.js';
import { DeveloperController } from '#app/controllers/developer/developer.controller.js';
import { developerRoutes } from './developer/developer.routes.js';
import { SettingsController } from '#app/controllers/settings/settings.controller.js';
import { settingsRoutes } from './settings/settings.routes.js';
import { DashboardController } from '#app/controllers/dashboard/dashboard.controller.js';
import { dashboardRoutes } from './dashboard/dashboard.routes.js';
import { SearchController } from '#app/controllers/search/search.controller.js';
import { searchRoutes } from './search/search.routes.js';
import { KnowledgeController } from '#app/controllers/knowledge/knowledge.controller.js';
import { knowledgeRoutes } from './knowledge/knowledge.routes.js';
import { VoiceHistoryController } from '#app/controllers/voice/voice-history.controller.js';
import { voiceHistoryRoutes } from './voice/voice-history.routes.js';
import { VoiceOptionsController } from '#app/controllers/voice/voice-options.controller.js';
import { voiceOptionsRoutes } from './voice/voice-options.routes.js';
import { VoiceCatalogController } from '#app/controllers/voice/voice-catalog.controller.js';
import { voiceCatalogRoutes } from './voice/voice-catalog.routes.js';
import { VoiceSectorsController } from '#app/controllers/voice/voice-sectors.controller.js';
import { voiceSectorsRoutes } from './voice/voice-sectors.routes.js';
import { VoicePresetsController } from '#app/controllers/voice/voice-presets.controller.js';
import { voicePresetsRoutes } from './voice/voice-presets.routes.js';
import { UnifiedVoiceController } from '#app/controllers/voice/unified-voice.controller.js';
import { unifiedVoiceRoutes } from './voice/unified-voice.routes.js';
import { VoiceMetricsController } from '#app/controllers/voice/voice-metrics.controller.js';
import { voiceMetricsRoutes } from './voice/voice-metrics.routes.js';
import { VoiceReportsController } from '#app/controllers/voice/voice-reports.controller.js';
import { voiceReportsRoutes } from './voice/voice-reports.routes.js';
import { VoiceAiController } from '#app/controllers/voice/voice-ai.controller.js';
import { voiceAiRoutes } from './voice/voice-ai.routes.js';
import { VoiceProvidersController } from '#app/controllers/voice/voice-providers.controller.js';
import { voiceProvidersRoutes } from './voice/voice-providers.routes.js';
import { VoiceLibraryController } from '#app/controllers/voice/voice-library.controller.js';
import { voiceLibraryRoutes } from './voice/voice-library.routes.js';
import { VoiceSpeechController } from '#app/controllers/voice/voice-speech.controller.js';
import { voiceSpeechRoutes } from './voice/voice-speech.routes.js';
import { VoiceClonesController } from '#app/controllers/voice/voice-clones.controller.js';
import { voiceClonesRoutes } from './voice/voice-clones.routes.js';
import { VoiceProfilesController } from '#app/controllers/voice/voice-profiles.controller.js';
import { voiceProfilesRoutes } from './voice/voice-profiles.routes.js';
import { VoiceAgentsController } from '#app/controllers/voice/voice-agents.controller.js';
import { voiceAgentsRoutes } from './voice/voice-agents.routes.js';
import { TwilioWebhookController } from '#app/controllers/voice/twilio-webhook.controller.js';
import { twilioWebhookRoutes } from './voice/twilio-webhook.routes.js';
import { VoiceGatewayController } from '#app/controllers/voice-gateway/voice-gateway.controller.js';
import { WebsiteCmsController } from '#app/controllers/platform/website-cms.controller.js';
import { websiteCmsRoutes, publicWebsiteRoutes } from './platform/website-cms.routes.js';
import { voiceGatewayRoutes } from './voice-gateway/voice-gateway.routes.js';

import { leadsRoutes, tasksRoutes } from './leads/leads.routes.js';
import { LeadsController } from '#app/controllers/leads/leads.controller.js';
import { creditsRoutes, topLevelCreditsRoutes } from './credits/credits.routes.js';
import { CreditsController } from '#app/controllers/credits/credits.controller.js';
import { analyticsRoutes } from './analytics/analytics.routes.js';
import { AnalyticsController } from '#app/controllers/analytics/analytics.controller.js';
import { platformRoutes } from './platform/platform.routes.js';
import { PlatformController } from '#app/controllers/platform/platform.controller.js';
import { superAdminRoutes } from './platform/super-admin.routes.js';
import { SuperAdminController } from '#app/controllers/platform/super-admin.controller.js';

export interface MountedRoutes {
  path: string;
  router: Router;
}

/** Every route of the API, relative to /api/v1. Order matters where paths overlap: the first match answers. */
export function apiRoutes(container: Container, guards: RouteGuards): MountedRoutes[] {
  const { config, prisma, services: s } = container;
  return [
    {
      path: '/support', router: supportRoutes(container, guards),
    },
    {
      path: '/admin/display-pricing',
      router: Router().post('/', guards.rateLimit('admin.displayPricing'), guards.authenticate, async (req,res) => {
        if (req.apiKey) throw new ForbiddenException('Platform administrator required');
        await s.platformService.assertAdmin(currentUser(req).id);
        const parsed = pricingSchema.safeParse(req.body);
        if (!parsed.success) throw new BadRequestException('Invalid regional prices or currency settings');
        const {version,...settings} = parsed.data;
        await prisma.$transaction(async tx => {
          const old = await tx.displayPricing.findUniqueOrThrow({where:{id:1}});
          const result = await tx.displayPricing.updateMany({where:{id:1,version},data:{settings,version:{increment:1}}});
          if (!result.count) throw new ConflictException('Refresh pricing settings before saving');
          await tx.auditLog.create({data:{actorUserId:currentUser(req).id,module:'billing',action:'UPDATE',
            entityType:'displayPricing',entityId:'1',oldValue:old.settings!,newValue:settings}});
        });
        res.json({version:version+1});
      }),
    },
    {
      path: '/public',
      router: Router().get('/pricing', guards.rateLimit('public.pricing'), async (_req,res) => {
        const row = await container.prisma.displayPricing.findUniqueOrThrow({where:{id:1}});
        res.set('Cache-Control','no-store').json({...row,catalog:catalog()});
      }).get('/rates', guards.rateLimit('public.rates'), async (_req,res) => {
        res.json({fx:await exchangeRates()});
      }).get('/platform', guards.rateLimit('public.platform'), async (_req, res) => {
        const [organizations, recent] = await Promise.all([
          prisma.organization.count(),
          prisma.organization.findMany({
            where: { status: 'ACTIVE' },
            orderBy: { createdAt: 'desc' },
            take: 24,
            select: { name: true },
          }),
        ]);
        const organizationNames = recent.map((o) => o.name).filter(Boolean);
        res.set('Cache-Control', 'public, max-age=10').json({ organizations, organizationNames });
      }),
    },
    { path: '/health', router: healthRoutes(new HealthController(s.healthService)) },
    { path: '/auth', router: authRoutes(new AuthController(s.authService, s.signupGuardService, s.passwordResetService, s.refreshCookieService), guards) },
    { path: '/auth/sessions', router: sessionsRoutes(new SessionsController(s.sessionService, s.refreshCookieService), guards) },
    { path: '/auth/oauth', router: oauthRoutes(new OAuthController(config, s.oAuthService, s.refreshCookieService), guards) },
    { path: '/auth', router: accountSecurityRoutes(new AccountSecurityController(s.accountSecurityService, s.authService, s.mfaService), guards) },
    { path: '/organizations', router: organizationsRoutes(new OrganizationsController(s.organizationsService), guards) },
    { path: '/organizations/:organizationId/workspaces', router: workspacesRoutes(new WorkspacesController(s.workspacesService), guards) },
    { path: '/organizations/:organizationId', router: organizationManagementRoutes(new OrganizationManagementController(s.organizationProfileService, s.brandingService, s.businessHoursService, s.holidaysService, s.organizationSettingsService), guards) },
    { path: '/reference', router: referenceDataRoutes(new ReferenceDataController(), guards) },
    { path: '/organizations/:organizationId/locations', router: locationsRoutes(new LocationsController(s.locationsService), guards) },
    { path: '/organizations/:organizationId/users/lookup', router: usersLookupRoutes(new UsersLookupController(s.usersService), guards) },
    { path: '/organizations/:organizationId/users', router: usersRoutes(new UsersController(s.usersService, s.invitationsService), guards) },
    { path: '/invitations', router: invitationsRoutes(new InvitationsController(s.invitationsService, s.refreshCookieService), guards) },
    { path: '/organizations/:organizationId/departments', router: departmentsRoutes(new DepartmentsController(s.departmentsService), guards) },
    { path: '/organizations/:organizationId/teams', router: teamsRoutes(new TeamsController(s.teamsService), guards) },
    { path: '/organizations/:organizationId/roles', router: rolesRoutes(new RolesController(s.rolesService), guards) },
    { path: '/organizations/:organizationId/permissions', router: permissionsRoutes(new PermissionsController(s.permissionsService), guards) },
    { path: '/organizations/:organizationId/api-keys', router: apiKeysRoutes(new ApiKeysController(s.apiKeysService), guards) },
    { path: '/organizations/:organizationId/webhooks', router: webhooksRoutes(new WebhooksController(s.webhooksService), guards) },
    { path: '/organizations/:organizationId/integrations', router: integrationsRoutes(new IntegrationsController(s.integrationsService), guards) },
    { path: '/integrations/oauth', router: integrationsOAuthCallbackRoutes(new IntegrationsOAuthCallbackController(s.integrationsService), guards) },
    { path: '/organizations/:organizationId/notifications', router: notificationsRoutes(new NotificationsController(s.notificationsService), guards) },
    { path: '/organizations/:organizationId/activity', router: activityRoutes(new ActivityController(s.activityQueryService, s.activityExportService), guards) },
    { path: '/organizations/:organizationId/audit', router: auditRoutes(new AuditController(s.auditQueryService, s.activityExportService), guards) },
    { path: '/organizations/:organizationId/storage', router: storageRoutes(new StorageController(s.storageService), guards) },
    { path: '/organizations/:organizationId/billing', router: billingRoutes(new BillingController(s.billingService, s.invoicesService, s.paymentMethodsService, s.billingProviderFactory, s.stripeSubscriptionService), guards) },
    { path: '/organizations/:organizationId/billing/subscription', router: subscriptionRoutes(new SubscriptionController(s.subscriptionService, s.stripeSubscriptionService), guards) },
    { path: '/plans', router: plansRoutes(new SubscriptionController(s.subscriptionService, s.stripeSubscriptionService), guards) },
    { path: '/subscription', router: subscriptionRoutes(new SubscriptionController(s.subscriptionService, s.stripeSubscriptionService), guards) },
    { path: '/credits', router: topLevelCreditsRoutes(new CreditsController(s.creditService), guards) },
    { path: '/webhooks/twilio', router: twilioWebhookRoutes(new TwilioWebhookController(s.twilioChannelService), guards) },
    { path: '/webhooks', router: razorpayWebhookRoutes(new SubscriptionController(s.subscriptionService, s.stripeSubscriptionService), guards) },
    { path: '/organizations/:organizationId/security', router: securityRoutes(new SecurityController(s.securitySettingsService, s.blockedIpsService, s.memberSessionsService, s.securityScoreService), guards) },
    { path: '/sso', router: ssoLoginRoutes(new SsoLoginController(s.ssoLoginService, config, s.refreshCookieService), guards) },
    { path: '/organizations/:organizationId/developer', router: developerRoutes(new DeveloperController(s.developerService, s.apiKeysService), guards) },
    { path: '/organizations/:organizationId/settings/ai', router: settingsRoutes(new SettingsController(s.settingsService), guards) },
    { path: '/organizations/:organizationId/dashboard', router: dashboardRoutes(new DashboardController(s.dashboardService), guards) },
    { path: '/organizations/:organizationId/leads', router: leadsRoutes(new LeadsController(s.leadsService), guards) },
    { path: '/organizations/:organizationId/tasks', router: tasksRoutes(new LeadsController(s.leadsService), guards) },
    { path: '/organizations/:organizationId/credits', router: creditsRoutes(new CreditsController(s.creditService), guards) },
    { path: '/organizations/:organizationId/analytics', router: analyticsRoutes(new AnalyticsController(s.analyticsService), guards) },
    { path: '/platform', router: platformRoutes(new PlatformController(s.platformService), new AuthController(s.authService, s.signupGuardService, s.passwordResetService, s.refreshCookieService), s.platformService, guards) },
    { path: '/admin', router: superAdminRoutes(new SuperAdminController(s.superAdminService, s.platformService, s.llmService.models), guards) },
    { path: '/admin/website', router: websiteCmsRoutes(new WebsiteCmsController(s.websiteCmsService), s.platformService, guards) },
    { path: '/website', router: publicWebsiteRoutes(new WebsiteCmsController(s.websiteCmsService), guards) },
    { path: '/organizations/:organizationId/search', router: searchRoutes(new SearchController(s.searchService), guards) },
    { path: '/knowledge', router: knowledgeRoutes(new KnowledgeController(s.knowledgeService, s.knowledgeIngestionService), guards) },
    { path: '/organizations/:organizationId/voice', router: voiceHistoryRoutes(new VoiceHistoryController(s.voiceHistoryService, s.voiceAgentBrainService), guards) },
    { path: '/organizations/:organizationId/voice', router: voiceOptionsRoutes(new VoiceOptionsController(s.voiceOptionsService), guards) },
    { path: '/organizations/:organizationId/voice', router: voiceSectorsRoutes(new VoiceSectorsController(s.voiceSectorsService), guards) },
    { path: '/organizations/:organizationId/voice', router: voiceCatalogRoutes(new VoiceCatalogController(s.voiceCatalogService), guards) },
    { path: '/organizations/:organizationId/voice', router: voicePresetsRoutes(new VoicePresetsController(s.voicePresetsService, s.voiceChangerService), guards) },
    { path: '/organizations/:organizationId/voices', router: unifiedVoiceRoutes(new UnifiedVoiceController(s.unifiedVoiceService), guards) },
    { path: '/voices', router: unifiedVoiceRoutes(new UnifiedVoiceController(s.unifiedVoiceService), guards) },
    { path: '/organizations/:organizationId/voice/analytics', router: voiceMetricsRoutes(new VoiceMetricsController(s.voiceMetricsService), guards) },
    { path: '/organizations/:organizationId/voice', router: voiceReportsRoutes(new VoiceReportsController(s.voiceCallsService, s.voiceDashboardService), guards) },
    { path: '/organizations/:organizationId/voice', router: voiceAiRoutes(new VoiceAiController(s.voiceSpeechService, s.voiceLibraryService, s.voiceAgentVoiceService, s.voiceAgentBrainService), guards) },
    { path: '/organizations/:organizationId/voice/providers', router: voiceProvidersRoutes(new VoiceProvidersController(s.voiceProvidersService), guards) },
    { path: '/organizations/:organizationId/voice/library', router: voiceLibraryRoutes(new VoiceLibraryController(s.voiceLibraryService), guards) },
    { path: '/organizations/:organizationId/voice', router: voiceSpeechRoutes(new VoiceSpeechController(s.voiceSpeechService, s.voiceUsageService, s.voiceGenerationsService), guards) },
    { path: '/organizations/:organizationId/voice', router: voiceClonesRoutes(new VoiceClonesController(s.voiceClonesService, s.voiceSpeechService), guards) },
    { path: '/organizations/:organizationId/voice/profiles', router: voiceProfilesRoutes(new VoiceProfilesController(s.voiceProfilesService, s.voiceSpeechService), guards) },
    { path: '/organizations/:organizationId/voice/agents', router: voiceAgentsRoutes(new VoiceAgentsController(s.agentDraftsService, s.voiceAgentVoiceService, s.voiceSpeechService, s.voiceAgentBrainService, s.llmService.models), guards) },
    { path: '/voice/gateway', router: voiceGatewayRoutes(new VoiceGatewayController(s.voiceGatewayService), guards) },
  ];
}

/** One router that serves a mount table. */
export function apiRouter(routes: MountedRoutes[]): Router {
  const router = Router();
  for (const { path, router: mounted } of routes) router.use(path, mounted);
  return router;
}
