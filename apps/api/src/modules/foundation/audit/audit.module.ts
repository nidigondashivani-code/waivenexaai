import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module.js';
import { AuditController } from './controllers/audit.controller.js';
import { AuditQueryService } from './services/audit-query.service.js';

/**
 * Foundation › Audit logs (read side). The writer, AuditService, is provided globally by
 * FoundationCoreModule so every module records changes without importing this module.
 */
@Module({
  imports: [ActivityModule],
  controllers: [AuditController],
  providers: [AuditQueryService],
  exports: [AuditQueryService],
})
export class AuditModule {}
