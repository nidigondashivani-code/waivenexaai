import { pathParam } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { DashboardService } from '#app/services/dashboard/dashboard.service.js';

export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /** Dashboard overview: organization, plan, usage, people, developer platform, security score, recent activity, system health */
  overview = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.dashboard.overview(organizationId, req.membership!.permissions));
  };
}
