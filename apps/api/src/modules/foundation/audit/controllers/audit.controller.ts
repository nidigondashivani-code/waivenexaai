import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { sendCsv, toCsv } from '#common/controllers/http/csv.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { ActivityExportService } from '#modules/foundation/activity/services/activity-export.service.js';
import { exportFilename } from '#modules/foundation/activity/services/utils/log-filters.js';
import { AuditQueryService } from '../services/audit-query.service.js';
import { AuditFilterDto } from '../models/dto/audit.dto.js';

const json = (v: unknown) => (v === null || v === undefined ? '' : JSON.stringify(v));

@ApiTags('audit')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/audit')
export class AuditController {
  constructor(
    private readonly audit: AuditQueryService,
    private readonly exporter: ActivityExportService,
  ) {}

  @Get()
  @Permissions('audit:read')
  @ApiOperation({ summary: 'Audit trail: filter by module, entity, action, user and date range; search; paginate' })
  list(@OrgId() organizationId: string, @Query() query: AuditFilterDto) {
    return this.audit.list(organizationId, query);
  }

  @Get('facets')
  @Permissions('audit:read')
  @ApiOperation({ summary: 'Filter options: modules and entity types present in the trail' })
  facets(@OrgId() organizationId: string) {
    return this.audit.facets(organizationId);
  }

  @Get('export')
  @Permissions('audit:export')
  @ApiProduces('text/csv')
  @ApiOperation({ summary: 'Download the filtered trail as CSV, with old and new values (max 10,000 rows)' })
  async export(@OrgId() organizationId: string, @Query() query: AuditFilterDto, @Res() res: Response) {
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
  }

  @Get(':auditId')
  @Permissions('audit:read')
  @ApiOperation({ summary: 'One change with old and new values' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'AUDIT_NOT_FOUND' })
  get(@OrgId() organizationId: string, @UuidParam('auditId') id: string) {
    return this.audit.get(organizationId, id);
  }
}
