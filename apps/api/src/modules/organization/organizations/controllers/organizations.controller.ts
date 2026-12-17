import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, type AuthUser } from '#common/controllers/decorators/current-user.decorator.js';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import {
  CreateOrganizationDto,
  OrganizationListResponseDto,
  OrganizationResponseDto,
} from '../models/dto/organization.dto.js';
import { OrganizationsService } from '../services/organizations.service.js';

@ApiTags('organizations')
@ApiBearerAuth()
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Post()
  @ApiOperation({ summary: 'Register an organization; the caller becomes OWNER' })
  @ApiCreatedResponse({ type: OrganizationResponseDto })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'SLUG_TAKEN' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOrganizationDto) {
    return this.organizations.create(user.id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Organizations I belong to' })
  @ApiOkResponse({ type: OrganizationListResponseDto })
  list(@CurrentUser() user: AuthUser) {
    return this.organizations.listForUser(user.id);
  }

  @Get(':organizationId')
  @Permissions('org:read')
  @ApiOperation({ summary: 'Get one organization (members only)' })
  @ApiOkResponse({ type: OrganizationResponseDto })
  get(@Param('organizationId', new ParseUUIDPipe()) organizationId: string, @Req() req: Request) {
    return this.organizations.get(organizationId, req.membership!.role);
  }
}
