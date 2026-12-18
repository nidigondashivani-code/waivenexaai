import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { sendCsv, toCsv } from '#common/controllers/http/csv.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { ActivityExportService } from '../services/activity-export.service.js';
import { ActivityQueryService } from '../services/activity-query.service.js';
import { ActivityFilterDto } from '../models/dto/activity.dto.js';
import { exportFilename } from '../services/utils/log-filters.js';

@ApiTags('activity')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/activity')
export class ActivityController {
  constructor(
    private readonly activity: ActivityQueryService,
    private readonly exporter: ActivityExportService,
  ) {}

  @Get()
  @Permissions('activity:read')
  @ApiOperation({ summary: 'Activity timeline: filter by category, user, action, target and date range; search; paginate' })
  list(@OrgId() organizationId: string, @Query() query: ActivityFilterDto) {
    return this.activity.list(organizationId, query);
  }

  @Get('facets')
  @Permissions('activity:read')
  @ApiOperation({ summary: 'Filter options: categories and known action types' })
  facets() {
    return this.activity.facets();
  }

  @Get('export')
  @Permissions('activity:export')
  @ApiProduces('text/csv')
  @ApiOperation({ summary: 'Download the filtered timeline as CSV (max 10,000 rows)' })
  async export(@OrgId() organizationId: string, @Query() query: ActivityFilterDto, @Res() res: Response) {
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
  }

  @Get(':activityId')
  @Permissions('activity:read')
  @ApiOperation({ summary: 'One entry with its metadata' })
  @ApiResponse({ status: 404, type: ErrorResponseDto, description: 'ACTIVITY_NOT_FOUND' })
  get(@OrgId() organizationId: string, @UuidParam('activityId') id: string) {
    return this.activity.get(organizationId, id);
  }
}
