import type { AppConfigService } from '#app/config/app-config.service.js';
import type { PrismaService } from '#app/prisma/prisma.service.js';
import { UnitOfWork } from '#app/prisma/unit-of-work.js';
import type { MailService } from '#app/services/mail/mail.service.js';
import { createStorageDriver } from '#app/services/storage/providers/create-storage-driver.js';
import { BUILT_IN_PROVIDERS } from '#app/services/voice/providers/voice-provider.registry.js';
import type { Repositories } from './repositories.js';
import { DomainEventsService } from '#app/events/domain-events.service.js';
import { ActivityExportService } from '#app/services/activity/activity-export.service.js';
import { ActivityQueryService } from '#app/services/activity/activity-query.service.js';
import { ActivityRecorder } from '#app/services/activity/activity-recorder.service.js';
import { OllamaService } from '#app/services/ai/llm/ollama.service.js';
import { LlmService } from '#app/services/ai/llm/llm.service.js';
import { ApiKeyAuthService } from '#app/services/api-keys/api-key-auth.service.js';
import { ApiKeyScopesService } from '#app/services/api-keys/api-key-scopes.service.js';
import { ApiKeysService } from '#app/services/api-keys/apikeys.service.js';
import { AuditQueryService } from '#app/services/audit/audit-query.service.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import { AccountPolicyService } from '#app/services/auth/account-policy.service.js';
import { AccountSecurityService } from '#app/services/auth/account-security.service.js';
import { AuthService } from '#app/services/auth/auth.service.js';
import { EmailVerificationService } from '#app/services/auth/email-verification.service.js';
import { JwtService } from '#app/services/auth/jwt.service.js';
import { MfaService } from '#app/services/auth/mfa.service.js';
import { OAuthService } from '#app/services/auth/oauth.service.js';
import { PasswordResetService } from '#app/services/auth/password-reset.service.js';
import { RefreshCookieService } from '#app/services/auth/refresh-cookie.service.js';
import { SessionService } from '#app/services/auth/session.service.js';
import { SignupGuardService } from '#app/services/auth/signup-guard.service.js';
import { OrganizationSignupService } from '#app/services/auth/organization-signup.service.js';
import { ProfileService } from '#app/services/users/profile.service.js';
import { TokenService } from '#app/services/auth/token.service.js';
import { BillingService } from '#app/services/billing/billing.service.js';
import { CouponsService } from '#app/services/billing/coupons.service.js';
import { InvoicesService } from '#app/services/billing/invoices.service.js';
import { PaymentMethodsService } from '#app/services/billing/payment-methods.service.js';
import { PlanAccessService } from '#app/services/billing/plan-access.service.js';
import { BillingProviderFactory } from '#app/services/billing/providers/billing-providers.js';
import { RazorpayGateway } from '#app/services/billing/providers/razorpay-gateway.js';
import { StripeGateway } from '#app/services/billing/providers/stripe-gateway.js';
import { StripeSubscriptionService } from '#app/services/billing/stripe-subscription.service.js';
import { SubscriptionService } from '#app/services/billing/subscription.service.js';
import { TrialExpiryWorker } from '#app/services/billing/trial-expiry.worker.js';
import { CreditService } from '#app/services/billing/credit.service.js';
import { LeadsService } from '#app/services/leads/leads.service.js';
import { AnalyticsService } from '#app/services/analytics/analytics.service.js';
import { PlatformService } from '#app/services/platform/platform.service.js';
import { SuperAdminService } from '#app/services/platform/super-admin.service.js';
import { WebsiteCmsService } from '#app/services/platform/website-cms.service.js';
import { UsageService } from '#app/services/billing/usage.service.js';
import { CacheService } from '#app/services/cache/cache.service.js';
import { RateLimitStorage } from '#app/services/cache/rate-limit.storage.js';
import { RedisService } from '#app/services/cache/redis.service.js';
import { MaintenanceService } from '#app/services/core/maintenance.service.js';
import { DashboardService } from '#app/services/dashboard/dashboard.service.js';
import { DepartmentsService } from '#app/services/departments/departments.service.js';
import { DeveloperService } from '#app/services/developer/developer.service.js';
import { HealthService } from '#app/services/health/health.service.js';
import { IntegrationsService } from '#app/services/integrations/integrations.service.js';
import { KnowledgeIndexer } from '#app/services/knowledge/knowledge-indexer.service.js';
import { KnowledgeIngestionService } from '#app/services/knowledge/knowledge-ingestion.service.js';
import { KnowledgeService } from '#app/services/knowledge/knowledge.service.js';
import { EmbeddingClient } from '#app/services/knowledge/providers/embedding.client.js';
import { IngestionClient } from '#app/services/knowledge/providers/ingestion.client.js';
import { KnowledgeConfig } from '#app/services/knowledge/providers/knowledge.config.js';
import { LocationsService } from '#app/services/locations/locations.service.js';
import { MemberDirectoryService } from '#app/services/members/member-directory.service.js';
import { NotificationRules } from '#app/services/notifications/events/notification-rules.js';
import { NotificationService } from '#app/services/notifications/notification.service.js';
import { NotificationsService } from '#app/services/notifications/notifications.service.js';
import { TwilioMessenger } from '#app/services/notifications/providers/twilio-messenger.js';
import { BrandingService } from '#app/services/organization-management/branding.service.js';
import { BusinessHoursService } from '#app/services/organization-management/business-hours.service.js';
import { HolidaysService } from '#app/services/organization-management/holidays.service.js';
import { OrganizationChangeRecorder } from '#app/services/organization-management/organization-change-recorder.service.js';
import { OrganizationProfileService } from '#app/services/organization-management/organization-profile.service.js';
import { OrganizationSettingsService } from '#app/services/organization-management/organization-settings.service.js';
import { OrganizationsService } from '#app/services/organizations/organizations.service.js';
import { PermissionCatalogService } from '#app/services/permissions/permission-catalog.service.js';
import { PermissionsService } from '#app/services/permissions/permissions.service.js';
import { MembershipResolver } from '#app/services/rbac/membership-resolver.service.js';
import { PermissionResolver } from '#app/services/rbac/permission-resolver.service.js';
import { RolesService } from '#app/services/roles/roles.service.js';
import { SearchService } from '#app/services/search/search.service.js';
import { AccessPolicyService } from '#app/services/security/access-policy.service.js';
import { BlockedIpsService } from '#app/services/security/blocked-ips.service.js';
import { EncryptionService } from '#app/services/security/encryption.service.js';
import { MemberSessionsService } from '#app/services/security/member-sessions.service.js';
import { SecurityScoreService } from '#app/services/security/security-score.service.js';
import { SecuritySettingsService } from '#app/services/security/security-settings.service.js';
import { SsoLoginService } from '#app/services/security/sso-login.service.js';
import { SettingsService } from '#app/services/settings/settings.service.js';
import { StorageService } from '#app/services/storage/storage.service.js';
import { TeamsService } from '#app/services/teams/teams.service.js';
import { InvitationsService } from '#app/services/users/invitations.service.js';
import { UsersService } from '#app/services/users/users.service.js';
import { GatewayEnv } from '#app/services/voice-gateway/providers/gateway-env.provider.js';
import { GatewayProviderRegistry } from '#app/services/voice-gateway/providers/gateway-provider.registry.js';
import { VoiceGatewayService } from '#app/services/voice-gateway/voice-gateway.service.js';
import { AgentDraftsService } from '#app/services/voice/agent-drafts.service.js';
import { VoiceProviderRegistry } from '#app/services/voice/providers/voice-provider.registry.js';
import { VoiceAgentBrainService } from '#app/services/voice/voice-agent-brain.service.js';
import { TwilioChannelService } from '#app/services/voice/twilio-channel.service.js';
import { VoiceAgentVoiceService } from '#app/services/voice/voice-agent-voice.service.js';
import { VoiceAudioStorage } from '#app/services/voice/voice-audio-storage.service.js';
import { VoiceCallsService } from '#app/services/voice/voice-calls.service.js';
import { VoiceCatalogService } from '#app/services/voice/voice-catalog.service.js';
import { VoiceClonesService } from '#app/services/voice/voice-clones.service.js';
import { VoiceDashboardService } from '#app/services/voice/voice-dashboard.service.js';
import { VoiceGenerationsService } from '#app/services/voice/voice-generations.service.js';
import { VoiceHistoryService } from '#app/services/voice/voice-history.service.js';
import { VoiceLibraryService } from '#app/services/voice/voice-library.service.js';
import { VoiceMetricsService } from '#app/services/voice/voice-metrics.service.js';
import { VoiceOptionsService } from '#app/services/voice/voice-options.service.js';
import { VoicePresetsService } from '#app/services/voice/voice-presets.service.js';
import { VoiceChangerService } from '#app/services/voice/voice-changer.service.js';
import { UnifiedVoiceService } from '#app/services/voice/unified-voice.service.js';
import { VoiceProfilesService } from '#app/services/voice/voice-profiles.service.js';
import { VoiceProviderManager } from '#app/services/voice/voice-provider-manager.service.js';
import { VoiceProvidersService } from '#app/services/voice/voice-providers.service.js';
import { VoiceSectorsService } from '#app/services/voice/voice-sectors.service.js';
import { VoiceSpeechService } from '#app/services/voice/voice-speech.service.js';
import { VoiceUsageService } from '#app/services/voice/voice-usage.service.js';
import { WebhookDeliveryService } from '#app/services/webhooks/webhook-delivery.service.js';
import { WebhookDispatcher } from '#app/services/webhooks/webhook-dispatcher.service.js';
import { WebhookWorker } from '#app/services/webhooks/webhook-dispatcher.service.js';
import { WebhooksService } from '#app/services/webhooks/webhooks.service.js';
import { WorkspacesService } from '#app/services/workspaces/workspaces.service.js';

export interface ServiceDependencies {
  config: AppConfigService;
  prisma: PrismaService;
  mail: MailService;
  repositories: Repositories;
}

/** Every service, created once and in dependency order. */
export function createServices({ config, prisma, mail, repositories: r }: ServiceDependencies) {
  const unitOfWork = new UnitOfWork(prisma);
  const storageDriver = createStorageDriver(config);

  // events
  const domainEventsService = new DomainEventsService();

  // services/activity
  const activityRecorder = new ActivityRecorder(r.activityRepository, domainEventsService);
  const activityExportService = new ActivityExportService(activityRecorder);

  // services/members
  const memberDirectoryService = new MemberDirectoryService(r.membersRepository);

  // services/activity
  const activityQueryService = new ActivityQueryService(r.activityRepository, memberDirectoryService);

  // services/ai
  const llmService = new LlmService(config, prisma);

  // services/cache
  const redisService = new RedisService(config);
  const cacheService = new CacheService(redisService);

  // services/billing
  const usageService = new UsageService(r.usageRepository);
  const planAccessService = new PlanAccessService(r.creditsRepository);

  // services/api-keys
  const apiKeyAuthService = new ApiKeyAuthService(r.apiKeyAuthRepository, cacheService, usageService);
  const apiKeyScopesService = new ApiKeyScopesService(r.apiKeysRepository);

  // services/audit
  const auditService = new AuditService(r.auditRepository);

  // services/api-keys
  const apiKeysService = new ApiKeysService(r.apiKeysRepository, apiKeyScopesService, auditService, domainEventsService, apiKeyAuthService, planAccessService);

  // services/audit
  const auditQueryService = new AuditQueryService(r.auditRepository, memberDirectoryService);

  // services/auth
  const accountPolicyService = new AccountPolicyService(r.accountPolicyRepository);

  // services/security
  const encryptionService = new EncryptionService(config);
  const accessPolicyService = new AccessPolicyService(r.accessPolicyRepository, cacheService);

  // services/auth
  const mfaService = new MfaService(r.userAccountRepository, cacheService, encryptionService, accessPolicyService, domainEventsService);
  const accountSecurityService = new AccountSecurityService(r.userAccountRepository, mfaService, accountPolicyService);
  const sessionService = new SessionService(r.sessionRepository, unitOfWork, config, accountPolicyService);
  const jwtService = new JwtService();
  const tokenService = new TokenService(jwtService, config);
  const emailVerificationService = new EmailVerificationService(r.emailVerificationRepository, r.userAccountRepository, config, mail);

  // services/rbac
  const permissionResolver = new PermissionResolver(r.permissionGrantsRepository, cacheService);

  // services/auth
  const authService = new AuthService(r.userAccountRepository, sessionService, tokenService, emailVerificationService, domainEventsService, permissionResolver, mfaService, accountPolicyService);
  const oAuthService = new OAuthService(r.userAccountRepository, r.oAuthAccountRepository, authService);
  const passwordResetService = new PasswordResetService(r.passwordResetRepository, r.userAccountRepository, config, mail, sessionService, accountPolicyService);
  const refreshCookieService = new RefreshCookieService(config);

  // services/billing
  const billingProviderFactory = new BillingProviderFactory(config);
  const creditService = new CreditService(r.creditsRepository, usageService, domainEventsService);
  const invoicesService = new InvoicesService(r.invoicesRepository, r.paymentMethodsRepository, auditService, domainEventsService);
  const couponsService = new CouponsService(r.couponsRepository);
  const billingService = new BillingService(r.billingRepository, r.invoicesRepository, r.couponsRepository, usageService, billingProviderFactory, invoicesService, couponsService, auditService, domainEventsService, config);
  const paymentMethodsService = new PaymentMethodsService(r.paymentMethodsRepository, auditService, domainEventsService);
  const razorpayGateway = new RazorpayGateway(config);
  const stripeGateway = new StripeGateway(config);
  const subscriptionService = new SubscriptionService(billingService, creditService, razorpayGateway, r.paymentTransactionsRepository, billingProviderFactory, auditService);
  const stripeSubscriptionService = new StripeSubscriptionService(billingService, creditService, stripeGateway, r.paymentTransactionsRepository, auditService, config);
  const trialExpiryWorker = new TrialExpiryWorker(subscriptionService, config);

  // services/cache
  const rateLimitStorage = new RateLimitStorage(redisService);
  const signupGuardService = new SignupGuardService(rateLimitStorage);

  // services/core
  const maintenanceService = new MaintenanceService(r.maintenanceRepository, config);

  // services/dashboard
  const dashboardService = new DashboardService(r.dashboardRepository, cacheService, redisService, usageService, activityQueryService);

  // services/departments
  const departmentsService = new DepartmentsService(r.departmentsRepository, memberDirectoryService, auditService, domainEventsService);

  // services/developer
  const developerService = new DeveloperService(r.developerRepository, apiKeyScopesService, config, auditService, domainEventsService);

  // services/health
  const healthService = new HealthService(r.healthRepository);

  // services/integrations
  const integrationsService = new IntegrationsService(r.integrationsRepository, encryptionService, cacheService, config, auditService, domainEventsService, planAccessService);

  // services/knowledge
  const knowledgeConfig = new KnowledgeConfig();
  const embeddingClient = new EmbeddingClient(knowledgeConfig);
  const knowledgeIndexer = new KnowledgeIndexer(unitOfWork, r.knowledgeIndexRepository, r.knowledgeSettingsRepository, embeddingClient, knowledgeConfig);
  const knowledgeService = new KnowledgeService(unitOfWork, r.knowledgeDirectoryRepository, r.knowledgeBasesRepository, r.knowledgeCollectionsRepository, r.knowledgeDocumentsRepository, r.knowledgeAuditRepository, r.knowledgeSettingsRepository, r.knowledgeSearchRepository, embeddingClient, auditService, creditService, planAccessService);
  const ingestionClient = new IngestionClient(knowledgeConfig);
  const knowledgeIngestionService = new KnowledgeIngestionService(knowledgeService, ingestionClient, knowledgeConfig);

  // services/locations
  const locationsService = new LocationsService(r.locationsRepository, auditService, domainEventsService);

  // services/notifications
  const twilioMessenger = new TwilioMessenger(config);
  const notificationService = new NotificationService(r.notificationsRepository, permissionResolver, mail, twilioMessenger, config);
  const notificationRules = new NotificationRules(domainEventsService, notificationService);
  const notificationsService = new NotificationsService(r.notificationsRepository, notificationService, twilioMessenger, auditService, domainEventsService);

  // services/organization-management
  const organizationChangeRecorder = new OrganizationChangeRecorder(auditService, domainEventsService);
  const brandingService = new BrandingService(r.brandingRepository, organizationChangeRecorder);
  const businessHoursService = new BusinessHoursService(r.businessHoursRepository, organizationChangeRecorder);
  const holidaysService = new HolidaysService(r.holidaysRepository, organizationChangeRecorder);
  const organizationProfileService = new OrganizationProfileService(r.organizationProfileRepository, organizationChangeRecorder);
  const organizationSettingsService = new OrganizationSettingsService(r.organizationSettingsRepository, organizationChangeRecorder);

  // services/organizations
  const organizationsService = new OrganizationsService(r.organizationsRepository, unitOfWork, creditService);

  // services/permissions
  const permissionCatalogService = new PermissionCatalogService(r.permissionsRepository);
  const permissionsService = new PermissionsService(r.permissionsRepository, permissionCatalogService, permissionResolver, auditService, domainEventsService);

  // services/rbac
  const membershipResolver = new MembershipResolver(r.membershipRepository, permissionResolver, accessPolicyService);

  // services/roles
  const rolesService = new RolesService(r.rolesRepository, memberDirectoryService, permissionCatalogService, permissionResolver, auditService, domainEventsService);

  // services/search
  const searchService = new SearchService(r.searchRepository);

  // services/security
  const blockedIpsService = new BlockedIpsService(r.securityRepository, auditService, domainEventsService, accessPolicyService);
  const memberSessionsService = new MemberSessionsService(r.securityRepository, sessionService, auditService, domainEventsService);
  const securitySettingsService = new SecuritySettingsService(r.securityRepository, auditService, domainEventsService, accessPolicyService, encryptionService, config);
  const securityScoreService = new SecurityScoreService(r.securityRepository, securitySettingsService);
  const ssoLoginService = new SsoLoginService(r.securityRepository, cacheService, encryptionService, domainEventsService, config, authService);

  // services/settings
  const settingsService = new SettingsService(r.settingsRepository, auditService, domainEventsService);

  // services/storage
  const storageService = new StorageService(r.storageRepository, storageDriver, config, auditService, domainEventsService);

  // services/teams
  const teamsService = new TeamsService(r.teamsRepository, memberDirectoryService, auditService, domainEventsService);

  // services/users
  const usersService = new UsersService(r.usersRepository, auditService, domainEventsService, permissionResolver, passwordResetService);
  const invitationsService = new InvitationsService(r.invitationsRepository, r.usersRepository, usersService, auditService, domainEventsService, permissionResolver, mail, config, authService, passwordResetService, planAccessService);

  // services/voice-gateway
  const gatewayEnv = new GatewayEnv(config);
  const gatewayProviderRegistry = new GatewayProviderRegistry();
  const voiceGatewayService = new VoiceGatewayService(gatewayEnv, gatewayProviderRegistry);

  // services/voice
  const voiceProviderRegistry = new VoiceProviderRegistry(BUILT_IN_PROVIDERS);
  const voiceProviderManager = new VoiceProviderManager(r.voiceProvidersRepository, voiceProviderRegistry, encryptionService, config);
  const voiceLibraryService = new VoiceLibraryService(r.voiceLibraryRepository, voiceProviderManager, cacheService, config);
  const voiceProfilesService = new VoiceProfilesService(r.voiceProfilesRepository, voiceLibraryService, auditService);
  const voiceAudioStorage = new VoiceAudioStorage(config);
  const voiceUsageService = new VoiceUsageService(r.voiceUsageRepository, voiceAudioStorage, creditService);
  const voiceSpeechService = new VoiceSpeechService(r.voiceSpeechRepository, voiceProviderManager, voiceLibraryService, voiceUsageService, config);
  const voiceAgentVoiceService = new VoiceAgentVoiceService(r.voiceAgentsRepository, voiceProviderManager, voiceLibraryService, voiceProfilesService, voiceSpeechService, auditService);
  const agentDraftsService = new AgentDraftsService(unitOfWork, r.voiceAgentsRepository, voiceAgentVoiceService, auditService, planAccessService, llmService.models);
  const voiceAgentBrainService = new VoiceAgentBrainService(r.voiceAgentsRepository, llmService, settingsService, voiceSpeechService, knowledgeService, creditService, prisma);
  const twilioChannelService = new TwilioChannelService(prisma, voiceAgentBrainService, config);
  const voiceOptionsService = new VoiceOptionsService(r.voiceOptionsRepository, unitOfWork, voiceLibraryService, auditService);
  const voiceCallsService = new VoiceCallsService(r.voiceCallsRepository, voiceOptionsService, auditService, creditService, prisma, planAccessService);
  const voiceCatalogService = new VoiceCatalogService(r.voiceCatalogRepository, unitOfWork, auditService);
  const voiceClonesService = new VoiceClonesService(r.voiceClonesRepository, voiceProviderManager, voiceLibraryService, cacheService, auditService, planAccessService);
  const voiceDashboardService = new VoiceDashboardService(r.voiceReportsRepository, voiceCallsService, cacheService);
  const voiceSectorsService = new VoiceSectorsService(r.voiceSectorsRepository, auditService);
  const voiceGenerationsService = new VoiceGenerationsService(voiceUsageService, voiceAudioStorage);
  const voiceHistoryService = new VoiceHistoryService(r.voiceHistoryRepository, voiceOptionsService, auditService, planAccessService);
  const voiceMetricsService = new VoiceMetricsService(r.voiceReportsRepository, cacheService);
  const voicePresetsService = new VoicePresetsService(r.voicePresetsRepository, unitOfWork, auditService);
  const voiceChangerService = new VoiceChangerService(prisma, creditService, auditService, voiceSpeechService);
  const unifiedVoiceService = new UnifiedVoiceService(prisma, creditService, auditService);
  const voiceProvidersService = new VoiceProvidersService(r.voiceProvidersRepository, voiceProviderManager, voiceLibraryService, voiceUsageService, encryptionService, auditService);

  // services/webhooks
  const webhookDeliveryService = new WebhookDeliveryService(r.webhookDeliveriesRepository, encryptionService, config, domainEventsService, auditService);
  const webhookDispatcher = new WebhookDispatcher(r.webhookDeliveriesRepository, domainEventsService, webhookDeliveryService);
  const webhookWorker = new WebhookWorker(r.webhookDeliveriesRepository, config, webhookDeliveryService);
  const webhooksService = new WebhooksService(r.webhooksRepository, encryptionService, webhookDeliveryService, auditService, domainEventsService, planAccessService);

  // services/workspaces
  const workspacesService = new WorkspacesService(r.workspacesRepository, memberDirectoryService, auditService, domainEventsService);

  // composed from the services above
  const organizationSignupService = new OrganizationSignupService(authService, organizationsService, r.userAccountRepository, creditService);

  // CRM, analytics and the platform administrators' API
  const leadsService = new LeadsService(r.leadsRepository, memberDirectoryService, auditService, domainEventsService);
  const analyticsService = new AnalyticsService(r.analyticsRepository, creditService);
  const platformService = new PlatformService(r.platformRepository, creditService, auditService, domainEventsService);
  const superAdminService = new SuperAdminService(r.superAdminRepository, platformService, creditService, auditService, billingService, subscriptionService);
  const websiteCmsService = new WebsiteCmsService(r.websiteRepository, auditService);
  const profileService = new ProfileService(r.userAccountRepository, authService, auditService);

  return {
    creditService,
    leadsService,
    analyticsService,
    platformService,
    superAdminService,
    websiteCmsService,
    domainEventsService,
    activityExportService,
    activityQueryService,
    activityRecorder,
    llmService,
    ollamaService: new OllamaService(config),
    apiKeyAuthService,
    apiKeyScopesService,
    apiKeysService,
    auditQueryService,
    auditService,
    accountPolicyService,
    accountSecurityService,
    authService,
    emailVerificationService,
    jwtService,
    mfaService,
    oAuthService,
    passwordResetService,
    refreshCookieService,
    sessionService,
    signupGuardService,
    organizationSignupService,
    profileService,
    tokenService,
    billingService,
    couponsService,
    invoicesService,
    paymentMethodsService,
    planAccessService,
    razorpayGateway,
    stripeGateway,
    stripeSubscriptionService,
    subscriptionService,
    trialExpiryWorker,
    billingProviderFactory,
    usageService,
    cacheService,
    rateLimitStorage,
    redisService,
    maintenanceService,
    dashboardService,
    departmentsService,
    developerService,
    healthService,
    integrationsService,
    knowledgeIndexer,
    knowledgeIngestionService,
    knowledgeService,
    embeddingClient,
    ingestionClient,
    knowledgeConfig,
    locationsService,
    memberDirectoryService,
    notificationRules,
    notificationService,
    notificationsService,
    twilioMessenger,
    brandingService,
    businessHoursService,
    holidaysService,
    organizationChangeRecorder,
    organizationProfileService,
    organizationSettingsService,
    organizationsService,
    permissionCatalogService,
    permissionsService,
    membershipResolver,
    permissionResolver,
    rolesService,
    searchService,
    accessPolicyService,
    blockedIpsService,
    encryptionService,
    memberSessionsService,
    securityScoreService,
    securitySettingsService,
    ssoLoginService,
    settingsService,
    storageService,
    teamsService,
    invitationsService,
    usersService,
    gatewayEnv,
    gatewayProviderRegistry,
    voiceGatewayService,
    agentDraftsService,
    voiceProviderRegistry,
    voiceAgentBrainService,
    twilioChannelService,
    voiceAgentVoiceService,
    voiceAudioStorage,
    voiceCallsService,
    voiceCatalogService,
    voiceClonesService,
    voiceDashboardService,
    voiceGenerationsService,
    voiceHistoryService,
    voiceLibraryService,
    voiceMetricsService,
    voiceOptionsService,
    voicePresetsService,
    voiceChangerService,
    unifiedVoiceService,
    voiceProfilesService,
    voiceSectorsService,
    voiceProviderManager,
    voiceProvidersService,
    voiceSpeechService,
    voiceUsageService,
    webhookDeliveryService,
    webhookDispatcher,
    webhookWorker,
    webhooksService,
    workspacesService,
  };
}

export type Services = ReturnType<typeof createServices>;
