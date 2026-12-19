import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { HealthService } from '#app/services/health/health.service.js';

export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** Liveness: the process is up (no dependencies, so a database outage doesn't restart-loop the API). */
  check = async (_req: Request, res: Response): Promise<void> => {
    return reply(res, 200, this.health.liveness());
  };

  /** Readiness: PostgreSQL answers `SELECT 1`. 503 with an error code (no details) when it doesn't. */
  database = async (_req: Request, res: Response): Promise<void> => {
    return reply(res, 200, await this.health.database());
  };
}
