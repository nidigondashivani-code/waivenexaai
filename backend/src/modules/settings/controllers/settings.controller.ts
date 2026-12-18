import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId } from '#shared/controllers/decorators/org-param.js';
import { SettingsService } from '../services/settings.service.js';
import { UpdateAiSettingsDto } from '../models/dto/ai-settings.dto.js';

@ApiTags('settings')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/settings/ai')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('options')
  @Permissions('settings:read')
  @ApiOperation({ summary: 'Models, tones and allowed ranges for the AI defaults form' })
  options() {
    return this.settings.options();
  }

  @Get()
  @Permissions('settings:read')
  @ApiOperation({ summary: 'AI defaults every AI module inherits (model, temperature, tone, prompt, guardrails…)' })
  get(@OrgId() organizationId: string) {
    return this.settings.getAi(organizationId);
  }

  @Patch()
  @Permissions('settings:update')
  @ApiOperation({ summary: 'Partially update the AI defaults' })
  update(@OrgId() organizationId: string, @Body() dto: UpdateAiSettingsDto) {
    return this.settings.updateAi(organizationId, dto);
  }

  @Post('reset')
  @HttpCode(HttpStatus.OK)
  @Permissions('settings:update')
  @ApiOperation({ summary: 'Restore the platform AI defaults' })
  reset(@OrgId() organizationId: string) {
    return this.settings.resetAi(organizationId);
  }
}
