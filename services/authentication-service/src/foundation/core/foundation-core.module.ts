import { Global, Module } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { ActivityRecorder } from '../activity/activity-recorder.service.js';
import { UsageService } from '../billing/usage.service.js';
import { ApiKeyAuthService } from '../apikeys/api-key-auth.service.js';
import { MaintenanceService } from './maintenance.service.js';

/**
 * Foundation services every module (and every future business module) uses directly:
 *   AuditService      – record data changes          ActivityRecorder – timeline (auto from events)
 *   UsageService      – metered usage (AI credits …)  ApiKeyAuthService – API key authentication
 * Plus, from CommonModule: DomainEventsService, CacheService, EncryptionService, PermissionResolver.
 */
@Global()
@Module({
  providers: [AuditService, ActivityRecorder, UsageService, ApiKeyAuthService, MaintenanceService],
  exports: [AuditService, ActivityRecorder, UsageService, ApiKeyAuthService],
})
export class FoundationCoreModule {}
