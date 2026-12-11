import { Module } from '@nestjs/common';
import { ActivityController } from './activity.controller.js';
import { ActivityExportService } from './activity-export.service.js';
import { ActivityQueryService } from './activity-query.service.js';

/**
 * Foundation › Activity logs (read side). The writer, ActivityRecorder, is provided globally by
 * FoundationCoreModule and fed automatically from domain events.
 */
@Module({
  controllers: [ActivityController],
  providers: [ActivityQueryService, ActivityExportService],
  exports: [ActivityQueryService, ActivityExportService],
})
export class ActivityModule {}
