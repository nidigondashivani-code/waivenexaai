import { pathParam, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { sendCsv, toCsv } from '#app/utils/csv.js';
import { ActivityExportService } from '#app/services/activity/activity-export.service.js';
import { exportFilename } from '#app/utils/activity/log-filters.js';
import { AuditQueryService } from '#app/services/audit/audit-query.service.js';
import { AuditFilterDto } from '#app/dto/audit/audit.dto.js';

const json = (v: unknown) => (v === null || v === undefined ? '' : JSON.stringify(v));

export class AuditController {
  constructor(
    private readonly audit: AuditQueryService,
    private readonly exporter: ActivityExportService,
  ) {}

  /** Audit trail: filter by module, entity, action, user and date range; search; paginate */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<AuditFilterDto>(req);
    return reply(res, 200, await this.audit.list(organizationId, query));
  };

  /** Filter options: modules and entity types present in the trail */
  facets = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.audit.facets(organizationId));
  };

  /** Download the filtered trail as CSV, with old and new values (max 10,000 rows) */
  export = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<AuditFilterDto>(req);
    const rows = await this.audit.exportRows(organizationId, query);
    await this.exporter.recorded(organizationId, 'audit', rows.length);
    const csv = toCsv(rows, [
      { header: 'Time (UTC)', value: (r) => r.createdAt },
      { header: 'Module', value: (r) => r.module },
      { header: 'Action', value: (r) => r.action },
      { header: 'Entity type', value: (r) => r.entityType },
      { header: 'Entity id', value: (r) => r.entityId },
      { header: 'Changed fields', value: (r) => r.changedFields },
      { header: 'Old value', value: (r) => json(r.oldValue) },
      { header: 'New value', value: (r) => json(r.newValue) },
      { header: 'Actor', value: (r) => r.actor.user?.name ?? r.actor.label ?? r.actor.type },
      { header: 'Actor email', value: (r) => r.actor.user?.email ?? '' },
      { header: 'IP', value: (r) => r.ip },
      { header: 'Browser', value: (r) => r.browser },
      { header: 'Request id', value: (r) => r.requestId },
    ]);
    sendCsv(res, exportFilename('audit-log'), csv);
  };

  /** One change with old and new values */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'auditId');
    return reply(res, 200, await this.audit.get(organizationId, id));
  };
}
