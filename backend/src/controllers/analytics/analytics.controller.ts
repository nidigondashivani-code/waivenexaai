import type { Request, Response } from 'express';
import { currentUser, pathParam, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { AnalyticsService } from '#app/services/analytics/analytics.service.js';
import type { AnalyticsQueryDto } from '#app/dto/analytics/analytics.dto.js';

export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  /** Organization analytics: employees, leads, AI usage, credits, subscription and employee productivity */
  overview = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.analytics.overview(pathParam(req, 'organizationId'), validatedQuery<AnalyticsQueryDto>(req).range));

  /** The caller's own analytics: their leads, tasks, AI requests and credit usage */
  me = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.analytics.personal(pathParam(req, 'organizationId'), currentUser(req).id, validatedQuery<AnalyticsQueryDto>(req).range));
}
