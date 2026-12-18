import { Body, Controller, Delete, Get, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { CurrentActor, type Actor } from './decorators/actor.js';
import { CreatePermissionDto, RemoveOverrideQueryDto, SetOverrideDto, UpdateMatrixDto, UpdatePermissionDto } from '../models/dto/permission.dto.js';
import { PermissionsService } from '../services/permissions.service.js';

@ApiTags('permissions')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS / PERMISSION_ESCALATION' })
@Controller('organizations/:organizationId/permissions')
export class PermissionsController {
  constructor(private readonly permissions: PermissionsService) {}

  @Get()
  @Permissions('role:read')
  @ApiOperation({ summary: 'Permission catalog: system permissions and custom permissions, grouped by module' })
  catalog(@OrgId() organizationId: string) {
    return this.permissions.getCatalog(organizationId);
  }

  @Get('matrix')
  @Permissions('role:read')
  @ApiOperation({ summary: 'Roles × permissions matrix (system roles are read-only)' })
  matrix(@OrgId() organizationId: string) {
    return this.permissions.matrix(organizationId);
  }

  @Put('matrix')
  @Permissions('role:update')
  @ApiOperation({ summary: 'Bulk-update custom-role cells of the matrix' })
  updateMatrix(@OrgId() organizationId: string, @Body() dto: UpdateMatrixDto, @CurrentActor() actor: Actor) {
    return this.permissions.updateMatrix(organizationId, dto.changes, actor);
  }

  @Get('custom')
  @Permissions('role:read')
  @ApiOperation({ summary: 'Custom permissions of the organization (with the number of roles using each)' })
  listCustom(@OrgId() organizationId: string) {
    return this.permissions.listCustom(organizationId);
  }

  @Post('custom')
  @Permissions('role:create')
  @ApiOperation({ summary: 'Create a custom permission ("<resource>:<action>", must not be a system key)' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'PERMISSION_EXISTS / PERMISSION_RESERVED' })
  create(@OrgId() organizationId: string, @Body() dto: CreatePermissionDto) {
    return this.permissions.create(organizationId, dto);
  }

  @Patch('custom/:permissionId')
  @Permissions('role:update')
  @ApiOperation({ summary: 'Rename / regroup a custom permission (the key is immutable)' })
  update(@OrgId() organizationId: string, @UuidParam('permissionId') id: string, @Body() dto: UpdatePermissionDto) {
    return this.permissions.update(organizationId, id, dto);
  }

  @Delete('custom/:permissionId')
  @Permissions('role:delete')
  @ApiOperation({ summary: 'Delete a custom permission (removed from every role and override)' })
  remove(@OrgId() organizationId: string, @UuidParam('permissionId') id: string) {
    return this.permissions.remove(organizationId, id);
  }

  @Get('users/:userId')
  @Permissions('role:read', 'member:read')
  @ApiOperation({ summary: "A member's effective permissions, each with its sources (base role, custom role, ALLOW, DENY)" })
  effective(@OrgId() organizationId: string, @UuidParam('userId') userId: string) {
    return this.permissions.effective(organizationId, userId);
  }

  @Put('users/:userId/overrides')
  @Permissions('member:update-role')
  @ApiOperation({ summary: 'Set an ALLOW / DENY override for a member (not the owner)' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'OWNER_NOT_RESTRICTABLE / UNKNOWN_PERMISSION' })
  setOverride(@OrgId() organizationId: string, @UuidParam('userId') userId: string, @Body() dto: SetOverrideDto, @CurrentActor() actor: Actor) {
    return this.permissions.setOverride(organizationId, userId, dto, actor);
  }

  @Delete('users/:userId/overrides')
  @Permissions('member:update-role')
  @ApiOperation({ summary: 'Remove an override (`?permission=<key>`)' })
  removeOverride(@OrgId() organizationId: string, @UuidParam('userId') userId: string, @Query() q: RemoveOverrideQueryDto, @CurrentActor() actor: Actor) {
    return this.permissions.removeOverride(organizationId, userId, q.permission, actor);
  }
}
