import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { OrgId } from '../../foundation/shared/org-param.js';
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
  async csv(@OrgId() org: string, @Query('range') range?: string) {
    const { series } = await this.metrics.report(org, range);
    return [Object.keys(series[0]!).join(','), ...series.map(row => Object.values(row).join(','))].join('\r\n');
  }
}
