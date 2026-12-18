import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { CurrentActor, type Actor } from '#modules/foundation/permissions/controllers/decorators/actor.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { AssignRoleDto, CreateRoleDto, DuplicateRoleDto, RoleMembersQueryDto, UpdateRoleDto } from '../models/dto/role.dto.js';
import { RolesService } from '../services/roles.service.js';

@ApiTags('roles')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS / PERMISSION_ESCALATION / ROLE_HIERARCHY' })
@Controller('organizations/:organizationId/roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  @Permissions('role:read')
  @ApiOperation({ summary: 'System roles (read-only) and custom roles, with permissions and member counts' })
  list(@OrgId() organizationId: string) {
    return this.roles.list(organizationId);
  }

  @Post()
  @Permissions('role:create')
  @ApiOperation({ summary: 'Create a custom role' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'ROLE_EXISTS / ROLE_KEY_RESERVED' })
  create(@OrgId() organizationId: string, @Body() dto: CreateRoleDto, @CurrentActor() actor: Actor) {
    return this.roles.create(organizationId, dto, actor);
  }

  @Get('system/:roleKey')
  @Permissions('role:read')
  @ApiOperation({ summary: 'A system role (OWNER, ADMIN, MANAGER, MEMBER, VIEWER) with its permissions' })
  getSystem(@OrgId() organizationId: string, @Param('roleKey') key: string) {
    return this.roles.getSystem(organizationId, key);
  }

  @Get('system/:roleKey/members')
  @Permissions('role:read', 'member:read')
  @ApiOperation({ summary: 'Members whose base role is this system role' })
  systemMembers(@OrgId() organizationId: string, @Param('roleKey') key: string, @Query() q: RoleMembersQueryDto) {
    return this.roles.systemMembers(organizationId, key, q);
  }

  @Get(':roleId')
  @Permissions('role:read')
  @ApiOperation({ summary: 'A custom role' })
  get(@OrgId() organizationId: string, @UuidParam('roleId') id: string) {
    return this.roles.get(organizationId, id);
  }

  @Patch(':roleId')
  @Permissions('role:update')
  @ApiOperation({ summary: 'Update a custom role (name, description, colour, permissions)' })
  update(@OrgId() organizationId: string, @UuidParam('roleId') id: string, @Body() dto: UpdateRoleDto, @CurrentActor() actor: Actor) {
    return this.roles.update(organizationId, id, dto, actor);
  }

  @Post(':roleId/duplicate')
  @Permissions('role:create')
  @ApiOperation({ summary: 'Copy a custom role (permissions, description and colour)' })
  duplicate(@OrgId() organizationId: string, @UuidParam('roleId') id: string, @Body() dto: DuplicateRoleDto, @CurrentActor() actor: Actor) {
    return this.roles.duplicate(organizationId, id, dto.name, actor);
  }

  @Delete(':roleId')
  @Permissions('role:delete')
  @ApiOperation({ summary: 'Delete a custom role (it is removed from every member)' })
  remove(@OrgId() organizationId: string, @UuidParam('roleId') id: string) {
    return this.roles.remove(organizationId, id);
  }

  @Get(':roleId/members')
  @Permissions('role:read', 'member:read')
  @ApiOperation({ summary: 'Members assigned this custom role' })
  members(@OrgId() organizationId: string, @UuidParam('roleId') id: string, @Query() q: RoleMembersQueryDto) {
    return this.roles.members(organizationId, id, q);
  }

  @Post(':roleId/members')
  @Permissions('member:update-role')
  @ApiOperation({ summary: 'Assign the role to members' })
  assign(@OrgId() organizationId: string, @UuidParam('roleId') id: string, @Body() dto: AssignRoleDto, @CurrentActor() actor: Actor) {
    return this.roles.assign(organizationId, id, dto.userIds, actor);
  }

  @Delete(':roleId/members/:userId')
  @Permissions('member:update-role')
  @ApiOperation({ summary: 'Take the role away from a member' })
  unassign(@OrgId() organizationId: string, @UuidParam('roleId') id: string, @UuidParam('userId') userId: string, @CurrentActor() actor: Actor) {
    return this.roles.unassign(organizationId, id, userId, actor);
  }
}
