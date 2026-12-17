import { Delete, Get, Patch, Post, Put, Body, Controller, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { VoiceListQueryDto } from '../models/dto/list.dto.js';
import { VoiceCatalogService } from '../services/voice-catalog.service.js';

@ApiTags('VoiceCatalog')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('organizations/:organizationId/voice')
export class VoiceCatalogController {
  constructor(private readonly service: VoiceCatalogService) {}

  @Get('knowledge')
  @Permissions('voice:read')
  sources(@OrgId() org: string, @Query() q: VoiceListQueryDto) {
    return this.service.list(org, q, 'knowledge');
  }

  @Post('knowledge')
  @Permissions('voice:create')
  createSource(@OrgId() org: string, @Body() body: unknown) {
    return this.service.saveSource(org, body);
  }

  @Put('knowledge/:id/agents')
  @Permissions('voice:create')
  link(@OrgId() org: string, @UuidParam('id') id: string, @Body() body: unknown) {
    return this.service.saveSource(org, body, id);
  }

  @Post('knowledge/:id/sync')
  @Permissions('voice:create')
  sync(@OrgId() org: string, @UuidParam('id') id: string) {
    return this.service.sync(org, id);
  }

  @Post('workflows/:id/test')
  @Permissions('voice:create')
  test(@OrgId() org: string, @UuidParam('id') id: string, @Body() body: unknown) {
    return this.service.test(org, id, body);
  }

  @Delete('knowledge/:id')
  @Permissions('voice:delete')
  deleteSource(@OrgId() org: string, @UuidParam('id') id: string) {
    return this.service.remove(org, id, 'knowledge');
  }

  @Get('workflows')
  @Permissions('voice:read')
  workflows(@OrgId() org: string, @Query() q: VoiceListQueryDto) {
    return this.service.list(org, q, 'workflows');
  }

  @Post('workflows')
  @Permissions('voice:create')
  createWorkflow(@OrgId() org: string, @Body() body: unknown) {
    return this.service.saveWorkflow(org, body);
  }

  @Patch('workflows/:id')
  @Permissions('voice:create')
  edit(@OrgId() org: string, @UuidParam('id') id: string, @Body() body: unknown) {
    return this.service.saveWorkflow(org, body, id);
  }

  @Post('workflows/:id/duplicate')
  @Permissions('voice:create')
  duplicate(@OrgId() org: string, @UuidParam('id') id: string) {
    return this.service.duplicate(org, id);
  }

  @Delete('workflows/:id')
  @Permissions('voice:delete')
  deleteWorkflow(@OrgId() org: string, @UuidParam('id') id: string) {
    return this.service.remove(org, id, 'workflows');
  }
}
