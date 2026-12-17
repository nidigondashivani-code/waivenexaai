import { Module } from '@nestjs/common';
import { ActivityModule } from '../foundation/activity/activity.module.js';
import { DashboardController } from './controllers/dashboard.controller.js';
import { DashboardRepository } from './repositories/dashboard.repository.js';
import { DashboardService } from './services/dashboard.service.js';

/** Foundation › Dashboard overview (one aggregated, permission-filtered, cached read). */
@Module({
  imports: [ActivityModule],
  controllers: [DashboardController],
  providers: [DashboardService, DashboardRepository],
  exports: [DashboardService],
})
export class DashboardModule {}
