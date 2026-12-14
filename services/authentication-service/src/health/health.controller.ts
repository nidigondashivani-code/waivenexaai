import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@ApiTags('health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Liveness: the process is up (no dependencies, so a database outage doesn't restart-loop the API). */
  @Get()
  check() {
    return { status: 'ok', service: 'authentication-service', time: new Date().toISOString() };
  }

  /** Readiness: PostgreSQL answers `SELECT 1`. 503 with an error code (no details) when it doesn't. */
  @Get('db')
  @ApiOkResponse({ description: 'Database reachable' })
  @ApiServiceUnavailableResponse({ description: 'Database unavailable' })
  async database() {
    const health = await this.prisma.check();
    if (health.status === 'down') {
      throw new ServiceUnavailableException({ code: health.code, message: 'Database unavailable', latencyMs: health.latencyMs });
    }
    return { status: 'ok', database: 'up', latencyMs: health.latencyMs, time: new Date().toISOString() };
  }
}
