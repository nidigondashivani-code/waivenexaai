import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { ProviderApiKeyDto, ProviderStatusQueryDto, RegisterProviderDto, TestProviderDto, UpdateProviderDto } from '../models/dto/provider.dto.js';
import { VoiceProvidersService } from '../services/voice-providers.service.js';

@ApiTags('voice')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/voice/providers')
export class VoiceProvidersController {
  constructor(private readonly providers: VoiceProvidersService) {}

  @Get()
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Registered voice providers (keys masked) and the provider catalog' })
  list(@OrgId() organizationId: string) {
    return this.providers.list(organizationId);
  }

  @Get('status')
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Health of every provider: last known, or live checks with ?live=true' })
  status(@OrgId() organizationId: string, @Query() q: ProviderStatusQueryDto) {
    return this.providers.status(organizationId, q.live === 'true' || q.live === '1');
  }

  @Get('health')
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Live health check of every provider (latency, quota); same body as GET status?live=true' })
  healthAll(@OrgId() organizationId: string) {
    return this.providers.status(organizationId, true);
  }

  @Post('test')
  @HttpCode(200)
  @Permissions('voice:manage')
  @ApiOperation({ summary: 'Test a provider connection (default provider; optionally a candidate key, not saved)' })
  testDefault(@OrgId() organizationId: string, @Body() dto: TestProviderDto) {
    return this.providers.test(organizationId, dto.provider, dto);
  }

  @Post()
  @Permissions('voice:manage')
  @ApiOperation({ summary: 'Register a provider (optionally with its API key, stored encrypted)' })
  register(@OrgId() organizationId: string, @Body() dto: RegisterProviderDto) {
    return this.providers.register(organizationId, dto);
  }

  @Get(':id')
  @Permissions('voice:read')
  @ApiOperation({ summary: 'One provider (id or key)' })
  get(@OrgId() organizationId: string, @Param('id') id: string) {
    return this.providers.get(organizationId, id);
  }

  @Patch(':id')
  @Permissions('voice:manage')
  @ApiOperation({ summary: 'Configure models, output format, base URL, timeout and prices' })
  update(@OrgId() organizationId: string, @UuidParam('id') id: string, @Body() dto: UpdateProviderDto) {
    return this.providers.update(organizationId, id, dto);
  }

  @Put(':id/api-key')
  @Permissions('voice:manage')
  @ApiOperation({ summary: 'Store or rotate the API key (encrypted), then test it and sync voices' })
  putKey(@OrgId() organizationId: string, @UuidParam('id') id: string, @Body() dto: ProviderApiKeyDto) {
    return this.providers.putKey(organizationId, id, dto);
  }

  @Delete(':id/api-key')
  @Permissions('voice:manage')
  @ApiOperation({ summary: 'Remove the stored API key (the platform key, if any, applies again)' })
  deleteKey(@OrgId() organizationId: string, @UuidParam('id') id: string) {
    return this.providers.deleteKey(organizationId, id);
  }

  @Post(':id/test')
  @HttpCode(200)
  @Permissions('voice:manage')
  @ApiOperation({ summary: 'Test the connection with the stored key' })
  test(@OrgId() organizationId: string, @UuidParam('id') id: string) {
    return this.providers.test(organizationId, id);
  }

  @Post(':id/health')
  @HttpCode(200)
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Live health check (latency, quota)' })
  health(@OrgId() organizationId: string, @UuidParam('id') id: string) {
    return this.providers.health(organizationId, id);
  }

  @Post(':id/enable')
  @HttpCode(200)
  @Permissions('voice:manage')
  enable(@OrgId() organizationId: string, @UuidParam('id') id: string) {
    return this.providers.setEnabled(organizationId, id, true);
  }

  @Post(':id/disable')
  @HttpCode(200)
  @Permissions('voice:manage')
  disable(@OrgId() organizationId: string, @UuidParam('id') id: string) {
    return this.providers.setEnabled(organizationId, id, false);
  }

  @Post(':id/default')
  @HttpCode(200)
  @Permissions('voice:manage')
  makeDefault(@OrgId() organizationId: string, @UuidParam('id') id: string) {
    return this.providers.makeDefault(organizationId, id);
  }

  @Post(':id/sync')
  @HttpCode(200)
  @Permissions('voice:manage')
  @ApiOperation({ summary: "Sync the provider's voices into the library (bypasses the cache)" })
  sync(@OrgId() organizationId: string, @UuidParam('id') id: string) {
    return this.providers.sync(organizationId, id);
  }

  @Delete(':id')
  @Permissions('voice:manage')
  @ApiOperation({ summary: 'Remove a provider and its synced voices' })
  remove(@OrgId() organizationId: string, @UuidParam('id') id: string) {
    return this.providers.remove(organizationId, id);
  }
}
