import { Module } from '@nestjs/common';
import { FoundationCoreModule } from './core/foundation-core.module.js';
import { OrganizationFoundationModule } from './organization/organization.module.js';
import { WorkspaceFoundationModule } from './workspace/workspace.module.js';
import { UsersModule } from './users/users.module.js';
import { DepartmentsModule } from './departments/departments.module.js';
import { TeamsModule } from './teams/teams.module.js';
import { RolesModule } from './roles/roles.module.js';
import { PermissionsCatalogModule } from './permissions/permissions.module.js';
import { ApiKeysModule } from './apikeys/apikeys.module.js';
import { WebhooksModule } from './webhooks/webhooks.module.js';
import { IntegrationsModule } from './integrations/integrations.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { ActivityModule } from './activity/activity.module.js';
import { AuditModule } from './audit/audit.module.js';
import { StorageModule } from './storage/storage.module.js';
import { BillingModule } from './billing/billing.module.js';
import { SecurityModule } from './security/security.module.js';
import { DeveloperModule } from './developer/developer.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { SearchModule } from './search/search.module.js';

/**
 * WaiveNexa AI Foundation Platform: identity, tenancy, RBAC, developer platform, notifications,
 * logs, storage, billing, security and settings. Business modules (Voice AI, CRM, WhatsApp AI,
 * AI Agents ...) import nothing from each other: they consume these modules' services and APIs.
 */
@Module({
  imports: [
    FoundationCoreModule,
    OrganizationFoundationModule,
    WorkspaceFoundationModule,
    UsersModule,
    DepartmentsModule,
    TeamsModule,
    RolesModule,
    PermissionsCatalogModule,
    ApiKeysModule,
    WebhooksModule,
    IntegrationsModule,
    NotificationsModule,
    ActivityModule,
    AuditModule,
    StorageModule,
    BillingModule,
    SecurityModule,
    DeveloperModule,
    SettingsModule,
    DashboardModule,
    SearchModule,
  ],
})
export class FoundationModule {}
