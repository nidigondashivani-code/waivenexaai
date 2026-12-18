import { Module } from '@nestjs/common';
import { HealthController } from './controllers/health.controller.js';
import { HealthRepository } from './models/repositories/health.repository.js';
import { HealthService } from './services/health.service.js';

/** Liveness (`/health`) and readiness (`/health/db`) probes. */
@Module({
  controllers: [HealthController],
  providers: [HealthService, HealthRepository],
})
export class HealthModule {}
