import { Delete, Get, Patch, Post, Body, Controller, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { VoiceListQueryDto } from '../models/dto/list.dto.js';
import { VoicePresetsService } from '../services/voice-presets.service.js';

@ApiTags('VoicePresets')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('organizations/:organizationId/voice')
export class VoicePresetsController {
  constructor(private readonly service: VoicePresetsService) {}

  @Get('changer/presets')
  @Permissions('voice:read')
  list(@OrgId() org: string, @Query() q: VoiceListQueryDto) {
    return this.service.list(org, q);
  }

  @Post('changer/presets')
  @Permissions('voice:create')
  create(@OrgId() org: string, @Body() body: unknown) {
    return this.service.save(org, body);
  }

  @Patch('changer/presets/:id')
  @Permissions('voice:create')
  edit(@OrgId() org: string, @UuidParam('id') id: string, @Body() body: unknown) {
    return this.service.save(org, body, id);
  }

  @Post('changer/presets/:id/default')
  @Permissions('voice:create')
  makeDefault(@OrgId() org: string, @UuidParam('id') id: string) {
    return this.service.save(org, { isDefault: true }, id);
  }

  @Post('changer/presets/:id/duplicate')
  @Permissions('voice:create')
  duplicate(@OrgId() org: string, @UuidParam('id') id: string) {
    return this.service.duplicate(org, id);
  }

  @Delete('changer/presets/:id')
  @Permissions('voice:delete')
  remove(@OrgId() org: string, @UuidParam('id') id: string) {
    return this.service.remove(org, id);
  }
}
