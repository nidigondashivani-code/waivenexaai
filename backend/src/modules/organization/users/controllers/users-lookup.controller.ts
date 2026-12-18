import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { OrgId } from '#shared/controllers/decorators/org-param.js';
import { UsersService } from '../services/users.service.js';

/** Lightweight people lookup for pickers in every module (active members only, max 50). */
@ApiTags('users')
@ApiBearerAuth()
@Controller('organizations/:organizationId/users/lookup')
export class UsersLookupController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Permissions('member:read')
  @ApiOperation({ summary: 'Search active members by name / email, or resolve ?ids=a,b' })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'ids', required: false, description: 'Comma-separated user ids' })
  lookup(@OrgId() organizationId: string, @Query('search') search?: string, @Query('ids') ids?: string) {
    return this.users.lookup(organizationId, search, ids);
  }
}
