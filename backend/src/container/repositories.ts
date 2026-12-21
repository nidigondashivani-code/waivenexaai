import type { PrismaService } from '#app/prisma/prisma.service.js';
import { ActivityRepository } from '#app/repositories/activity/activity.repository.js';
import { ApiKeyAuthRepository } from '#app/repositories/api-keys/api-key-auth.repository.js';
import { ApiKeysRepository } from '#app/repositories/api-keys/apikeys.repository.js';
import { AuditRepository } from '#app/repositories/audit/audit.repository.js';
import { AccountPolicyRepository } from '#app/repositories/auth/account-policy.repository.js';
import { EmailVerificationRepository } from '#app/repositories/auth/email-verification.repository.js';
import { OAuthAccountRepository } from '#app/repositories/auth/oauth-account.repository.js';
import { PasswordResetRepository } from '#app/repositories/auth/password-reset.repository.js';
import { SessionRepository } from '#app/repositories/auth/session.repository.js';
import { UserAccountRepository } from '#app/repositories/auth/user-account.repository.js';
import { BillingRepository } from '#app/repositories/billing/billing.repository.js';
import { AnalyticsRepository } from '#app/repositories/analytics/analytics.repository.js';
import { LeadsRepository } from '#app/repositories/leads/leads.repository.js';
import { PlatformRepository } from '#app/repositories/platform/platform.repository.js';
import { SuperAdminRepository } from '#app/repositories/platform/super-admin.repository.js';
import { WebsiteRepository } from '#app/repositories/platform/website.repository.js';
import { CouponsRepository } from '#app/repositories/billing/coupons.repository.js';
import { CreditsRepository } from '#app/repositories/billing/credits.repository.js';
import { InvoicesRepository } from '#app/repositories/billing/invoices.repository.js';
import { PaymentMethodsRepository } from '#app/repositories/billing/payment-methods.repository.js';
import { PaymentTransactionsRepository } from '#app/repositories/billing/payment-transactions.repository.js';
import { UsageRepository } from '#app/repositories/billing/usage.repository.js';
import { AccessPolicyRepository } from '#app/repositories/common/access-policy.repository.js';
import { MembershipRepository } from '#app/repositories/common/membership.repository.js';
import { PermissionGrantsRepository } from '#app/repositories/common/permission-grants.repository.js';
import { MaintenanceRepository } from '#app/repositories/core/maintenance.repository.js';
import { DashboardRepository } from '#app/repositories/dashboard/dashboard.repository.js';
import { DepartmentsRepository } from '#app/repositories/departments/departments.repository.js';
import { DeveloperRepository } from '#app/repositories/developer/developer.repository.js';
import { HealthRepository } from '#app/repositories/health/health.repository.js';
import { IntegrationsRepository } from '#app/repositories/integrations/integrations.repository.js';
import { KnowledgeAuditRepository } from '#app/repositories/knowledge/knowledge-audit.repository.js';
import { KnowledgeBasesRepository } from '#app/repositories/knowledge/knowledge-bases.repository.js';
import { KnowledgeCollectionsRepository } from '#app/repositories/knowledge/knowledge-collections.repository.js';
import { KnowledgeDirectoryRepository } from '#app/repositories/knowledge/knowledge-directory.repository.js';
import { KnowledgeDocumentsRepository } from '#app/repositories/knowledge/knowledge-documents.repository.js';
import { KnowledgeIndexRepository } from '#app/repositories/knowledge/knowledge-index.repository.js';
import { KnowledgeSearchRepository } from '#app/repositories/knowledge/knowledge-search.repository.js';
import { KnowledgeSettingsRepository } from '#app/repositories/knowledge/knowledge-settings.repository.js';
import { LocationsRepository } from '#app/repositories/locations/locations.repository.js';
import { MembersRepository } from '#app/repositories/members/members.repository.js';
import { NotificationsRepository } from '#app/repositories/notifications/notifications.repository.js';
import { BrandingRepository } from '#app/repositories/organization-management/branding.repository.js';
import { BusinessHoursRepository } from '#app/repositories/organization-management/business-hours.repository.js';
import { HolidaysRepository } from '#app/repositories/organization-management/holidays.repository.js';
import { OrganizationProfileRepository } from '#app/repositories/organization-management/organization-profile.repository.js';
import { OrganizationSettingsRepository } from '#app/repositories/organization-management/organization-settings.repository.js';
import { OrganizationsRepository } from '#app/repositories/organizations/organizations.repository.js';
import { PermissionsRepository } from '#app/repositories/permissions/permissions.repository.js';
import { RolesRepository } from '#app/repositories/roles/roles.repository.js';
import { SearchRepository } from '#app/repositories/search/search.repository.js';
import { SecurityRepository } from '#app/repositories/security/security.repository.js';
import { SettingsRepository } from '#app/repositories/settings/settings.repository.js';
import { StorageRepository } from '#app/repositories/storage/storage.repository.js';
import { TeamsRepository } from '#app/repositories/teams/teams.repository.js';
import { InvitationsRepository } from '#app/repositories/users/invitations.repository.js';
import { UsersRepository } from '#app/repositories/users/users.repository.js';
import { VoiceAgentsRepository } from '#app/repositories/voice/voice-agents.repository.js';
import { VoiceCallsRepository } from '#app/repositories/voice/voice-calls.repository.js';
import { VoiceCatalogRepository } from '#app/repositories/voice/voice-catalog.repository.js';
import { VoiceClonesRepository } from '#app/repositories/voice/voice-clones.repository.js';
import { VoiceHistoryRepository } from '#app/repositories/voice/voice-history.repository.js';
import { VoiceLibraryRepository } from '#app/repositories/voice/voice-library.repository.js';
import { VoiceOptionsRepository } from '#app/repositories/voice/voice-options.repository.js';
import { VoicePresetsRepository } from '#app/repositories/voice/voice-presets.repository.js';
import { VoiceSectorsRepository } from '#app/repositories/voice/voice-sectors.repository.js';
import { VoiceProfilesRepository } from '#app/repositories/voice/voice-profiles.repository.js';
import { VoiceProvidersRepository } from '#app/repositories/voice/voice-providers.repository.js';
import { VoiceReportsRepository } from '#app/repositories/voice/voice-reports.repository.js';
import { VoiceSpeechRepository } from '#app/repositories/voice/voice-speech.repository.js';
import { VoiceUsageRepository } from '#app/repositories/voice/voice-usage.repository.js';
import { WebhookDeliveriesRepository } from '#app/repositories/webhooks/webhook-deliveries.repository.js';
import { WebhooksRepository } from '#app/repositories/webhooks/webhooks.repository.js';
import { WorkspacesRepository } from '#app/repositories/workspaces/workspaces.repository.js';

/** Every repository. They are the only classes that talk to Prisma. */
export function createRepositories(prisma: PrismaService) {
  return {
    activityRepository: new ActivityRepository(prisma),
    apiKeyAuthRepository: new ApiKeyAuthRepository(prisma),
    apiKeysRepository: new ApiKeysRepository(prisma),
    auditRepository: new AuditRepository(prisma),
    accountPolicyRepository: new AccountPolicyRepository(prisma),
    emailVerificationRepository: new EmailVerificationRepository(prisma),
    oAuthAccountRepository: new OAuthAccountRepository(prisma),
    passwordResetRepository: new PasswordResetRepository(prisma),
    sessionRepository: new SessionRepository(prisma),
    userAccountRepository: new UserAccountRepository(prisma),
    billingRepository: new BillingRepository(prisma),
    couponsRepository: new CouponsRepository(prisma),
    creditsRepository: new CreditsRepository(prisma),
    analyticsRepository: new AnalyticsRepository(prisma),
    leadsRepository: new LeadsRepository(prisma),
    platformRepository: new PlatformRepository(prisma),
    superAdminRepository: new SuperAdminRepository(prisma),
    websiteRepository: new WebsiteRepository(prisma),
    invoicesRepository: new InvoicesRepository(prisma),
    paymentMethodsRepository: new PaymentMethodsRepository(prisma),
    paymentTransactionsRepository: new PaymentTransactionsRepository(prisma),
    usageRepository: new UsageRepository(prisma),
    accessPolicyRepository: new AccessPolicyRepository(prisma),
    membershipRepository: new MembershipRepository(prisma),
    permissionGrantsRepository: new PermissionGrantsRepository(prisma),
    maintenanceRepository: new MaintenanceRepository(prisma),
    dashboardRepository: new DashboardRepository(prisma),
    departmentsRepository: new DepartmentsRepository(prisma),
    developerRepository: new DeveloperRepository(prisma),
    healthRepository: new HealthRepository(prisma),
    integrationsRepository: new IntegrationsRepository(prisma),
    knowledgeAuditRepository: new KnowledgeAuditRepository(prisma),
    knowledgeBasesRepository: new KnowledgeBasesRepository(prisma),
    knowledgeCollectionsRepository: new KnowledgeCollectionsRepository(prisma),
    knowledgeDirectoryRepository: new KnowledgeDirectoryRepository(prisma),
    knowledgeDocumentsRepository: new KnowledgeDocumentsRepository(prisma),
    knowledgeIndexRepository: new KnowledgeIndexRepository(prisma),
    knowledgeSearchRepository: new KnowledgeSearchRepository(prisma),
    knowledgeSettingsRepository: new KnowledgeSettingsRepository(prisma),
    locationsRepository: new LocationsRepository(prisma),
    membersRepository: new MembersRepository(prisma),
    notificationsRepository: new NotificationsRepository(prisma),
    brandingRepository: new BrandingRepository(prisma),
    businessHoursRepository: new BusinessHoursRepository(prisma),
    holidaysRepository: new HolidaysRepository(prisma),
    organizationProfileRepository: new OrganizationProfileRepository(prisma),
    organizationSettingsRepository: new OrganizationSettingsRepository(prisma),
    organizationsRepository: new OrganizationsRepository(prisma),
    permissionsRepository: new PermissionsRepository(prisma),
    rolesRepository: new RolesRepository(prisma),
    searchRepository: new SearchRepository(prisma),
    securityRepository: new SecurityRepository(prisma),
    settingsRepository: new SettingsRepository(prisma),
    storageRepository: new StorageRepository(prisma),
    teamsRepository: new TeamsRepository(prisma),
    invitationsRepository: new InvitationsRepository(prisma),
    usersRepository: new UsersRepository(prisma),
    voiceAgentsRepository: new VoiceAgentsRepository(prisma),
    voiceCallsRepository: new VoiceCallsRepository(prisma),
    voiceCatalogRepository: new VoiceCatalogRepository(prisma),
    voiceClonesRepository: new VoiceClonesRepository(prisma),
    voiceHistoryRepository: new VoiceHistoryRepository(prisma),
    voiceLibraryRepository: new VoiceLibraryRepository(prisma),
    voiceOptionsRepository: new VoiceOptionsRepository(prisma),
    voicePresetsRepository: new VoicePresetsRepository(prisma),
    voiceProfilesRepository: new VoiceProfilesRepository(prisma),
    voiceSectorsRepository: new VoiceSectorsRepository(prisma),
    voiceProvidersRepository: new VoiceProvidersRepository(prisma),
    voiceReportsRepository: new VoiceReportsRepository(prisma),
    voiceSpeechRepository: new VoiceSpeechRepository(prisma),
    voiceUsageRepository: new VoiceUsageRepository(prisma),
    webhookDeliveriesRepository: new WebhookDeliveriesRepository(prisma),
    webhooksRepository: new WebhooksRepository(prisma),
    workspacesRepository: new WorkspacesRepository(prisma),
  };
}

export type Repositories = ReturnType<typeof createRepositories>;
