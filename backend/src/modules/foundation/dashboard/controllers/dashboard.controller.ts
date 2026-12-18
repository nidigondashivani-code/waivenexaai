import { Controller, Get, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId } from '#shared/controllers/decorators/org-param.js';
import { DashboardService } from '../services/dashboard.service.js';

@ApiTags('dashboard')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('overview')
  @Permissions('org:read')
  @ApiOperation({
    summary: 'Dashboard overview: organization, plan, usage, people, developer platform, security score, recent activity, system health',
    description: 'Sections the caller lacks permission for are omitted. Cached for 30 seconds per organization.',
  })
  overview(@OrgId() organizationId: string, @Req() req: Request) {
    return this.dashboard.overview(organizationId, req.membership!.permissions);
  }
}
