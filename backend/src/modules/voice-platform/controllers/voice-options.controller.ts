import { Get, Post, Put, Body, Controller } from '@nestjs/common';
import { ApiBearerAuth, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { OrgId } from '#shared/controllers/decorators/org-param.js';
import { VoiceOptionsService } from '../services/voice-options.service.js';

@ApiTags('VoiceOptions')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('organizations/:organizationId/voice')
export class VoiceOptionsController {
  constructor(private readonly service: VoiceOptionsService) {}

  @Get('settings')
  @Permissions('voice:read')
  settings(@OrgId() org: string) {
    return this.service.get(org);
  }

  @Put('settings')
  @Permissions('voice:manage')
  save(@OrgId() org: string, @Body() body: unknown) {
    return this.service.save(org, body, false);
  }

  @Post('settings/cache/clear')
  @Permissions('voice:manage')
  clear(@OrgId() org: string) {
    return this.service.clear(org);
  }

  @Get('calls/config')
  @Permissions('voice:read')
  config(@OrgId() org: string) {
    return this.service.config(org);
  }

  @Put('calls/config')
  @Permissions('voice:manage')
  saveConfig(@OrgId() org: string, @Body() body: unknown) {
    return this.service.save(org, body, true);
  }
}
