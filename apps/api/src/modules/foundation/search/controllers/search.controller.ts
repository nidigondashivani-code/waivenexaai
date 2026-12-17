import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId } from '#shared/controllers/decorators/org-param.js';
import { SearchQueryDto } from '../models/dto/search.dto.js';
import { SearchService } from '../services/search.service.js';

@ApiTags('search')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get()
  @Permissions('org:read')
  @ApiOperation({
    summary: 'Global search across users, teams, departments, API keys, workspaces, webhooks, integrations, files and custom roles',
    description: 'Each type is included only when the caller holds that module\'s read permission. At most `limit` results per type.',
  })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'VALIDATION_ERROR (q shorter than 2 characters)' })
  run(@OrgId() organizationId: string, @Query() query: SearchQueryDto, @Req() req: Request) {
    const membership = req.membership!;
    return this.search.search(organizationId, query, { permissions: membership.permissions, userId: membership.userId });
  }
}
