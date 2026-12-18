import { Body, Controller, Delete, Get, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { AddTeamMembersDto, CreateTeamDto, ListTeamsQueryDto, SetTeamMembersDto, UpdateTeamDto } from '../models/dto/team.dto.js';
import { TeamsService } from '../services/teams.service.js';

@ApiTags('teams')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/teams')
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get()
  @Permissions('team:read')
  @ApiOperation({ summary: 'List teams (search, filter by department or member, sort, paginate)' })
  list(@OrgId() organizationId: string, @Query() query: ListTeamsQueryDto) {
    return this.teams.list(organizationId, query);
  }

  @Post()
  @Permissions('team:create')
  @ApiOperation({ summary: 'Create a team' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'TEAM_EXISTS' })
  create(@OrgId() organizationId: string, @Body() dto: CreateTeamDto) {
    return this.teams.create(organizationId, dto);
  }

  @Get(':teamId')
  @Permissions('team:read')
  @ApiOperation({ summary: 'Team with its members' })
  get(@OrgId() organizationId: string, @UuidParam('teamId') id: string) {
    return this.teams.get(organizationId, id);
  }

  @Patch(':teamId')
  @Permissions('team:update')
  @ApiOperation({ summary: 'Update name, description, department, manager (and optionally the member list)' })
  update(@OrgId() organizationId: string, @UuidParam('teamId') id: string, @Body() dto: UpdateTeamDto) {
    return this.teams.update(organizationId, id, dto);
  }

  @Put(':teamId/members')
  @Permissions('team:update')
  @ApiOperation({ summary: 'Replace the member list (the manager always stays a member)' })
  setMembers(@OrgId() organizationId: string, @UuidParam('teamId') id: string, @Body() dto: SetTeamMembersDto) {
    return this.teams.setMembers(organizationId, id, dto.userIds);
  }

  @Post(':teamId/members')
  @Permissions('team:update')
  @ApiOperation({ summary: 'Add members (existing members are kept)' })
  addMembers(@OrgId() organizationId: string, @UuidParam('teamId') id: string, @Body() dto: AddTeamMembersDto) {
    return this.teams.addMembers(organizationId, id, dto.userIds);
  }

  @Delete(':teamId/members/:userId')
  @Permissions('team:update')
  @ApiOperation({ summary: 'Remove a member (not the manager)' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'TEAM_MANAGER_REQUIRED' })
  removeMember(@OrgId() organizationId: string, @UuidParam('teamId') id: string, @UuidParam('userId') userId: string) {
    return this.teams.removeMember(organizationId, id, userId);
  }

  @Delete(':teamId')
  @Permissions('team:delete')
  @ApiOperation({ summary: 'Delete a team (its members stay in the organization)' })
  remove(@OrgId() organizationId: string, @UuidParam('teamId') id: string) {
    return this.teams.remove(organizationId, id);
  }
}
