import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { VoiceCallsService } from '../services/voice-calls.service.js';
import { VoiceDashboardService } from '../services/voice-dashboard.service.js';
import { CallQueryDto } from '../models/dto/call-query.dto.js';

@ApiTags('Voice reporting')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('organizations/:organizationId/voice')
export class VoiceReportsController {
  constructor(private readonly calls: VoiceCallsService, private readonly dashboard: VoiceDashboardService) {}

  @Get('dashboard')
  @Permissions('voice:read')
  overview(@OrgId() org: string) {
    return this.dashboard.load(org);
  }

  @Get('calls')
  @Permissions('voice:read')
  history(@OrgId() org: string, @Query() query: CallQueryDto) {
    return this.calls.list(org, query);
  }

  @Get('calls/live')
  @Permissions('voice:read')
  live(@OrgId() org: string) {
    return this.calls.live(org);
  }

  @Post('calls/outbound')
  @Permissions('voice:create')
  outbound(@OrgId() org: string, @Body() data: unknown) {
    return this.calls.outbound(org, data);
  }

  @Post('calls/simulate-inbound')
  @Permissions('voice:create')
  inbound(@OrgId() org: string, @Body() data: unknown) {
    return this.calls.inbound(org, data);
  }

  @Post('calls/:id/transfer')
  @Permissions('voice:create')
  transfer(@OrgId() org: string, @UuidParam('id') id: string, @Body() data: unknown) {
    return this.calls.transition(org, id, 'transfer', data);
  }

  @Post('calls/:id/end')
  @Permissions('voice:create')
  end(@OrgId() org: string, @UuidParam('id') id: string) {
    return this.calls.transition(org, id, 'end');
  }

  @Post('calls/:id/retry')
  @Permissions('voice:create')
  retry(@OrgId() org: string, @UuidParam('id') id: string) {
    return this.calls.transition(org, id, 'retry');
  }

  @Get('calls/:callId')
  @Permissions('voice:read')
  detail(@OrgId() org: string, @UuidParam('callId') id: string) {
    return this.calls.detail(org, id);
  }
}
