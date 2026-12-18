import { Delete, Get, Header, Controller, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { ConversationQueryDto, HistoryQueryDto } from '../models/dto/call-query.dto.js';
import { VoiceHistoryService } from '../services/voice-history.service.js';

@ApiTags('VoiceHistory')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('organizations/:organizationId/voice')
export class VoiceHistoryController {
  constructor(private readonly service: VoiceHistoryService) {}

  @Get('conversations')
  @Permissions('voice:read')
  sessions(@OrgId() org: string, @Query() q: ConversationQueryDto) {
    return this.service.sessions(org, q);
  }

  @Get('conversations/:id')
  @Permissions('voice:read')
  session(@OrgId() org: string, @UuidParam('id') id: string) {
    return this.service.session(org, id);
  }

  @Get('conversations/:id/transcript')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @Header('Cache-Control', 'private, no-store')
  @Permissions('voice:read')
  transcript(@OrgId() org: string, @UuidParam('id') id: string) {
    return this.service.transcript(org, id, false);
  }

  @Get('recordings')
  @Permissions('voice:read')
  recordings(@OrgId() org: string, @Query() q: HistoryQueryDto) {
    return this.service.recordings(org, q);
  }

  @Get('recordings/summary')
  @Permissions('voice:read')
  summary(@OrgId() org: string) {
    return this.service.totals(org);
  }

  @Get('recordings/:id/transcript')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @Header('Cache-Control', 'private, no-store')
  @Permissions('voice:read')
  download(@OrgId() org: string, @UuidParam('id') id: string) {
    return this.service.transcript(org, id, true);
  }

  @Delete('recordings/:id')
  @Permissions('voice:delete')
  remove(@OrgId() org: string, @UuidParam('id') id: string) {
    return this.service.remove(org, id);
  }
}
