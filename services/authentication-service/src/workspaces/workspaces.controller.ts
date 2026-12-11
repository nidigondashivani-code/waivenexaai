import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator.js';
import { Permissions } from '../common/decorators/permissions.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { ErrorResponseDto } from '../auth/dto/auth-responses.dto.js';
import { CreateWorkspaceDto, WorkspaceListResponseDto, WorkspaceResponseDto } from './dto/workspace.dto.js';
import { WorkspacesService } from './workspaces.service.js';

@ApiTags('workspaces')
@ApiBearerAuth()
@Controller('organizations/:organizationId/workspaces')
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Post()
  @Roles('ADMIN')
  @Permissions('workspace:create')
  @ApiOperation({ summary: 'Create a workspace (ADMIN or OWNER of the organization)' })
  @ApiCreatedResponse({ type: WorkspaceResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_ROLE' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'SLUG_TAKEN' })
  create(
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateWorkspaceDto,
  ) {
    return this.workspaces.create(organizationId, user.id, dto);
  }

  @Get()
  @Permissions('workspace:read')
  @ApiOperation({ summary: 'List workspaces in the organization (any member)' })
  @ApiOkResponse({ type: WorkspaceListResponseDto })
  list(@Param('organizationId', new ParseUUIDPipe()) organizationId: string) {
    return this.workspaces.list(organizationId);
  }
}
