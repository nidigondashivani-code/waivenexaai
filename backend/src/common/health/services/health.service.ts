import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { HealthRepository } from '../models/repositories/health.repository.js';

@Injectable()
export class HealthService {
  constructor(private readonly health: HealthRepository) {}

  /** Liveness: the process is up (no dependencies, so a database outage doesn't restart-loop the API). */
  liveness() {
    return { status: 'ok', service: 'authentication-service', time: new Date().toISOString() };
  }

  /** Readiness: PostgreSQL answers `SELECT 1`. 503 with an error code (no details) when it doesn't. */
  async database() {
    const health = await this.health.ping();
    if (health.status === 'down') {
      throw new ServiceUnavailableException({ code: health.code, message: 'Database unavailable', latencyMs: health.latencyMs });
    }
    return { status: 'ok', database: 'up', latencyMs: health.latencyMs, time: new Date().toISOString() };
  }
}
