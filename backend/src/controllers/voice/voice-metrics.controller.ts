import { pathParam, queryValue } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { VoiceMetricsService } from '#app/services/voice/voice-metrics.service.js';

export class VoiceMetricsController {
  constructor(private readonly metrics: VoiceMetricsService) {}

  report = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const range = queryValue(req, 'range');
    return reply(res, 200, await this.metrics.report(org, range));
  };

  csv = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const range = queryValue(req, 'range');
    return reply(res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', 'attachment; filename="voice-analytics.csv"'), 200, await this.metrics.exportCsv(org, range));
  };
}
