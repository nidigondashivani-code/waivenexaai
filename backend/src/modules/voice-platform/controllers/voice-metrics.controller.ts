import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { OrgId } from '#shared/controllers/decorators/org-param.js';
import { VoiceMetricsService } from '../services/voice-metrics.service.js';

@ApiTags('Voice analytics')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('organizations/:organizationId/voice/analytics')
export class VoiceMetricsController {
  constructor(private readonly metrics: VoiceMetricsService) {}

  @Get()
  @Permissions('voice:read')
  report(@OrgId() org: string, @Query('range') range?: string) {
    return this.metrics.report(org, range);
  }

  @Get('export')
  @Permissions('voice:read')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="voice-analytics.csv"')
  csv(@OrgId() org: string, @Query('range') range?: string) {
    return this.metrics.exportCsv(org, range);
  }
}
