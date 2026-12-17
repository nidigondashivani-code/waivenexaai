import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { Roles } from '#common/controllers/decorators/roles.decorator.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import {
  AddWorkspaceMembersDto,
  CreateWorkspaceDto,
  ListWorkspacesQueryDto,
  UpdateWorkspaceDto,
  UpdateWorkspaceMemberDto,
  UpdateWorkspaceSettingsDto,
  WorkspaceListResponseDto,
  WorkspaceResponseDto,
} from '../models/dto/workspace.dto.js';
import { WorkspacesService } from '../services/workspaces.service.js';

@ApiTags('workspaces')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/workspaces')
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Post()
  @Roles('ADMIN')
  @Permissions('workspace:create')
  @ApiOperation({ summary: 'Create a workspace (ADMIN or OWNER of the organization). The creator becomes its admin.' })
  @ApiCreatedResponse({ type: WorkspaceResponseDto })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'SLUG_TAKEN' })
  create(@OrgId() organizationId: string, @Req() req: Request, @Body() dto: CreateWorkspaceDto) {
    return this.workspaces.create(organizationId, req.membership?.userId ?? null, dto);
  }

  @Get()
  @Permissions('workspace:read')
  @ApiOperation({ summary: 'List workspaces in the organization (optionally ?status=ACTIVE|ARCHIVED&search=)' })
  @ApiOkResponse({ type: WorkspaceListResponseDto })
  list(@OrgId() organizationId: string, @Query() query: ListWorkspacesQueryDto) {
    return this.workspaces.list(organizationId, query);
  }

  @Get(':workspaceId')
  @Permissions('workspace:read')
  @ApiOperation({ summary: 'Workspace with its settings' })
  get(@OrgId() organizationId: string, @UuidParam('workspaceId') id: string) {
    return this.workspaces.get(organizationId, id);
  }

  @Patch(':workspaceId')
  @Permissions('workspace:update')
  @ApiOperation({ summary: 'Rename, change slug or description' })
  @ApiOkResponse({ type: WorkspaceResponseDto })
  update(@OrgId() organizationId: string, @UuidParam('workspaceId') id: string, @Body() dto: UpdateWorkspaceDto) {
    return this.workspaces.update(organizationId, id, dto);
  }

  @Post(':workspaceId/archive')
  @HttpCode(HttpStatus.OK)
  @Permissions('workspace:update')
  @ApiOperation({ summary: 'Archive (hidden from the switcher; data kept)' })
  archive(@OrgId() organizationId: string, @UuidParam('workspaceId') id: string) {
    return this.workspaces.archive(organizationId, id);
  }

  @Post(':workspaceId/restore')
  @HttpCode(HttpStatus.OK)
  @Permissions('workspace:update')
  @ApiOperation({ summary: 'Restore an archived workspace' })
  restore(@OrgId() organizationId: string, @UuidParam('workspaceId') id: string) {
    return this.workspaces.restore(organizationId, id);
  }

  @Delete(':workspaceId')
  @Permissions('workspace:delete')
  @ApiOperation({ summary: 'Permanently delete a workspace (members and settings are removed; files are kept unassigned)' })
  remove(@OrgId() organizationId: string, @UuidParam('workspaceId') id: string) {
    return this.workspaces.remove(organizationId, id);
  }

  // ── Members ──────────────────────────────────────────────────────────────
  @Get(':workspaceId/members')
  @Permissions('workspace:read')
  @ApiOperation({ summary: 'Workspace members and their workspace role' })
  members(@OrgId() organizationId: string, @UuidParam('workspaceId') id: string) {
    return this.workspaces.members(organizationId, id);
  }

  @Post(':workspaceId/members')
  @Permissions('workspace:update')
  @ApiOperation({ summary: 'Add active organization members (already-present people are skipped)' })
  addMembers(@OrgId() organizationId: string, @UuidParam('workspaceId') id: string, @Req() req: Request, @Body() dto: AddWorkspaceMembersDto) {
    return this.workspaces.addMembers(organizationId, id, req.membership?.userId ?? null, dto.userIds, dto.role);
  }

  @Patch(':workspaceId/members/:userId')
  @Permissions('workspace:update')
  @ApiOperation({ summary: "Change a member's workspace role" })
  updateMember(
    @OrgId() organizationId: string,
    @UuidParam('workspaceId') id: string,
    @UuidParam('userId') userId: string,
    @Body() dto: UpdateWorkspaceMemberDto,
  ) {
    return this.workspaces.updateMember(organizationId, id, userId, dto.role);
  }

  @Delete(':workspaceId/members/:userId')
  @Permissions('workspace:update')
  @ApiOperation({ summary: 'Remove someone from the workspace' })
  removeMember(@OrgId() organizationId: string, @UuidParam('workspaceId') id: string, @UuidParam('userId') userId: string) {
    return this.workspaces.removeMember(organizationId, id, userId);
  }

  // ── Settings / preferences ───────────────────────────────────────────────
  @Get(':workspaceId/settings')
  @Permissions('workspace:read')
  @ApiOperation({ summary: 'Workspace settings (time zone / language overrides, colour, icon, preferences)' })
  getSettings(@OrgId() organizationId: string, @UuidParam('workspaceId') id: string) {
    return this.workspaces.getSettings(organizationId, id);
  }

  @Patch(':workspaceId/settings')
  @Permissions('workspace:update')
  @ApiOperation({ summary: 'Partially update settings; `preferences` is merged (null removes a key)' })
  updateSettings(@OrgId() organizationId: string, @UuidParam('workspaceId') id: string, @Body() dto: UpdateWorkspaceSettingsDto) {
    return this.workspaces.updateSettings(organizationId, id, dto);
  }
}
