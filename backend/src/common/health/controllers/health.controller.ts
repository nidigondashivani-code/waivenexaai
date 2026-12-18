import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '#common/controllers/decorators/public.decorator.js';
import { HealthService } from '../services/health.service.js';

@ApiTags('health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** Liveness: the process is up (no dependencies, so a database outage doesn't restart-loop the API). */
  @Get()
  check() {
    return this.health.liveness();
  }

  /** Readiness: PostgreSQL answers `SELECT 1`. 503 with an error code (no details) when it doesn't. */
  @Get('db')
  @ApiOkResponse({ description: 'Database reachable' })
  @ApiServiceUnavailableResponse({ description: 'Database unavailable' })
  database() {
    return this.health.database();
  }
}
