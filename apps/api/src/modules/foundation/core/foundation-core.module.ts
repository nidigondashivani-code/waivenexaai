import { Global, Module } from '@nestjs/common';
import { ApiKeyAuthenticator } from '#common/interfaces/api-key-authenticator.interface.js';
import { AuditService } from '../audit/services/audit.service.js';
import { AuditRepository } from '../audit/repositories/audit.repository.js';
import { ActivityRecorder } from '../activity/services/activity-recorder.service.js';
import { ActivityRepository } from '../activity/repositories/activity.repository.js';
import { UsageService } from '../billing/services/usage.service.js';
import { UsageRepository } from '../billing/repositories/usage.repository.js';
import { ApiKeyAuthService } from '#modules/developer/apikeys/services/api-key-auth.service.js';
import { ApiKeyAuthRepository } from '#modules/developer/apikeys/repositories/api-key-auth.repository.js';
import { MembersRepository } from '#shared/repositories/members.repository.js';
import { MemberDirectoryService } from '#shared/services/member-directory.service.js';
import { MaintenanceService } from './services/maintenance.service.js';
import { MaintenanceRepository } from './repositories/maintenance.repository.js';

/**
 * Foundation services every module (and every future business module) uses directly:
 *   AuditService      – record data changes          ActivityRecorder – timeline (auto from events)
 *   UsageService      – metered usage (AI credits …)  ApiKeyAuthService – API key authentication
 *   MemberDirectoryService – active-member checks and actor lookups
 * Plus, from CommonModule: DomainEventsService, CacheService, EncryptionService, PermissionResolver.
 * ApiKeyAuthService is also bound to common's ApiKeyAuthenticator token, which JwtAuthGuard injects.
 */
@Global()
@Module({
  providers: [
    AuditService,
    AuditRepository,
    ActivityRecorder,
    ActivityRepository,
    UsageService,
    UsageRepository,
    ApiKeyAuthService,
    ApiKeyAuthRepository,
    { provide: ApiKeyAuthenticator, useExisting: ApiKeyAuthService },
    MembersRepository,
    MemberDirectoryService,
    MaintenanceService,
    MaintenanceRepository,
  ],
  exports: [
    AuditService,
    AuditRepository,
    ActivityRecorder,
    ActivityRepository,
    UsageService,
    ApiKeyAuthService,
    ApiKeyAuthenticator,
    MemberDirectoryService,
  ],
})
export class FoundationCoreModule {}
