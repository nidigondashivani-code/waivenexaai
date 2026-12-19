import { pathParam, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { sendCsv, toCsv } from '#app/utils/csv.js';
import { ActivityExportService } from '#app/services/activity/activity-export.service.js';
import { ActivityQueryService } from '#app/services/activity/activity-query.service.js';
import { ActivityFilterDto } from '#app/dto/activity/activity.dto.js';
import { exportFilename } from '#app/utils/activity/log-filters.js';

export class ActivityController {
  constructor(
    private readonly activity: ActivityQueryService,
    private readonly exporter: ActivityExportService,
  ) {}

  /** Activity timeline: filter by category, user, action, target and date range; search; paginate */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<ActivityFilterDto>(req);
    return reply(res, 200, await this.activity.list(organizationId, query));
  };

  /** Filter options: categories and known action types */
  facets = async (_req: Request, res: Response): Promise<void> => {
    return reply(res, 200, this.activity.facets());
  };

  /** Download the filtered timeline as CSV (max 10,000 rows) */
  export = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<ActivityFilterDto>(req);
    const rows = await this.activity.exportRows(organizationId, query);
    await this.exporter.recorded(organizationId, 'activity', rows.length);
    const csv = toCsv(rows, [
      { header: 'Time (UTC)', value: (r) => r.createdAt },
      { header: 'Category', value: (r) => r.category },
      { header: 'Action', value: (r) => r.action },
      { header: 'Actor', value: (r) => r.actor.user?.name ?? r.actor.label ?? r.actor.type },
      { header: 'Actor email', value: (r) => r.actor.user?.email ?? '' },
      { header: 'Description', value: (r) => r.description },
      { header: 'Target type', value: (r) => r.target?.type ?? '' },
      { header: 'Target id', value: (r) => r.target?.id ?? '' },
      { header: 'IP', value: (r) => r.ip },
      { header: 'Browser', value: (r) => r.browser },
    ]);
    sendCsv(res, exportFilename('activity'), csv);
  };

  /** One entry with its metadata */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'activityId');
    return reply(res, 200, await this.activity.get(organizationId, id));
  };
}
