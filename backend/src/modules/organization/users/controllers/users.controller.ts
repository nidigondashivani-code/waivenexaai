import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiProduces, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { sendCsv } from '#common/controllers/http/csv.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import {
  BulkUserIdsDto,
  ChangeRoleDto,
  CreateUserDto,
  ExportUsersQueryDto,
  ImportUsersDto,
  InviteUserDto,
  ListUsersQueryDto,
  SetCustomRolesDto,
  SetTeamsDto,
  UpdateUserDto,
} from '../models/dto/users.dto.js';
import { InvitationsService } from '../services/invitations.service.js';
import { actorFrom } from '../services/utils/member-policy.js';
import { UsersService } from '../services/users.service.js';

const actor = (req: Request) => actorFrom(req.membership!);

interface UploadedCsv {
  buffer: Buffer;
  size: number;
  originalname: string;
}

@ApiTags('users')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS / ROLE_HIERARCHY' })
@Controller('organizations/:organizationId/users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly invitations: InvitationsService,
  ) {}

  @Get()
  @Permissions('member:read')
  @ApiOperation({ summary: 'List members (search name/email; filter by status, role, department, team, custom role; sort; paginate)' })
  list(@OrgId() organizationId: string, @Query() query: ListUsersQueryDto) {
    return this.users.list(organizationId, query);
  }

  @Get('export')
  @Permissions('member:export')
  @ApiOperation({ summary: 'Download the member directory as CSV (same filters as the list)' })
  @ApiProduces('text/csv')
  async export(@OrgId() organizationId: string, @Query() query: ExportUsersQueryDto, @Res() res: Response) {
    sendCsv(res, `members-${new Date().toISOString().slice(0, 10)}.csv`, await this.users.exportCsv(organizationId, query));
  }

  @Post()
  @Permissions('member:invite')
  @ApiOperation({ summary: 'Create a user (new account, or add an existing account) as an ACTIVE member' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'MEMBER_EXISTS / ALREADY_INVITED / ACCOUNT_EXISTS' })
  create(@OrgId() organizationId: string, @Req() req: Request, @Body() dto: CreateUserDto) {
    return this.invitations.create(organizationId, actor(req), dto);
  }

  @Post('invite')
  @Permissions('member:invite')
  @ApiOperation({ summary: 'Invite someone by email (7-day link). They join as INVITED until they accept.' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'MEMBER_EXISTS / ALREADY_INVITED' })
  invite(@OrgId() organizationId: string, @Req() req: Request, @Body() dto: InviteUserDto) {
    return this.invitations.invite(organizationId, actor(req), dto);
  }

  @Post('import')
  @HttpCode(HttpStatus.OK)
  @Permissions('member:invite', 'member:import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 1_000_000, files: 1 } }))
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' }, csv: { type: 'string' } },
      description: 'Columns: email (required), first name, last name, name, role, department, job title',
    },
  })
  @ApiOperation({ summary: 'Bulk-invite from CSV (max 500 rows). Returns a result per row.' })
  import(@OrgId() organizationId: string, @Req() req: Request, @Body() dto: ImportUsersDto, @UploadedFile() file?: UploadedCsv) {
    const csv = file ? file.buffer.toString('utf8') : dto.csv;
    if (!csv?.trim()) throw new BadRequestException({ message: 'Attach a CSV file', code: 'CSV_EMPTY' });
    return this.invitations.importCsv(organizationId, actor(req), csv);
  }

  @Post('bulk/deactivate')
  @HttpCode(HttpStatus.OK)
  @Permissions('member:update')
  @ApiOperation({ summary: 'Deactivate several members; returns a result per user' })
  bulkDeactivate(@OrgId() organizationId: string, @Req() req: Request, @Body() dto: BulkUserIdsDto) {
    return this.users.bulkDeactivate(organizationId, actor(req), dto.userIds);
  }

  @Get(':userId')
  @Permissions('member:read')
  @ApiOperation({ summary: 'Member detail: department, teams, custom roles, permission overrides, workspaces, invitation' })
  get(@OrgId() organizationId: string, @UuidParam('userId') userId: string) {
    return this.users.get(organizationId, userId);
  }

  @Patch(':userId')
  @Permissions('member:update')
  @ApiOperation({ summary: 'Edit name, phone, job title and department' })
  update(@OrgId() organizationId: string, @UuidParam('userId') userId: string, @Req() req: Request, @Body() dto: UpdateUserDto) {
    return this.users.update(organizationId, actor(req), userId, dto);
  }

  @Patch(':userId/role')
  @Permissions('member:update-role')
  @ApiOperation({ summary: 'Change the base role (never above your own; the last owner keeps the role)' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'LAST_OWNER' })
  changeRole(@OrgId() organizationId: string, @UuidParam('userId') userId: string, @Req() req: Request, @Body() dto: ChangeRoleDto) {
    return this.users.changeRole(organizationId, actor(req), userId, dto.role);
  }

  @Put(':userId/roles')
  @Permissions('member:update-role')
  @ApiOperation({ summary: 'Replace the custom roles assigned to the member' })
  setRoles(@OrgId() organizationId: string, @UuidParam('userId') userId: string, @Req() req: Request, @Body() dto: SetCustomRolesDto) {
    return this.users.setCustomRoles(organizationId, actor(req), userId, dto.roleIds);
  }

  @Put(':userId/teams')
  @Permissions('member:update')
  @ApiOperation({ summary: 'Replace the teams the member belongs to' })
  setTeams(@OrgId() organizationId: string, @UuidParam('userId') userId: string, @Req() req: Request, @Body() dto: SetTeamsDto) {
    return this.users.setTeams(organizationId, actor(req), userId, dto.teamIds);
  }

  @Post(':userId/deactivate')
  @HttpCode(HttpStatus.OK)
  @Permissions('member:update')
  @ApiOperation({ summary: 'Deactivate: the member keeps their seat but loses access' })
  deactivate(@OrgId() organizationId: string, @UuidParam('userId') userId: string, @Req() req: Request) {
    return this.users.deactivate(organizationId, actor(req), userId);
  }

  @Post(':userId/reactivate')
  @HttpCode(HttpStatus.OK)
  @Permissions('member:update')
  @ApiOperation({ summary: 'Reactivate a deactivated member' })
  reactivate(@OrgId() organizationId: string, @UuidParam('userId') userId: string, @Req() req: Request) {
    return this.users.reactivate(organizationId, actor(req), userId);
  }

  @Post(':userId/password-reset')
  @HttpCode(HttpStatus.OK)
  @Permissions('member:update')
  @ApiOperation({ summary: 'Email the member a single-use password reset link' })
  passwordReset(@OrgId() organizationId: string, @UuidParam('userId') userId: string, @Req() req: Request) {
    return this.users.sendPasswordReset(organizationId, actor(req), userId);
  }

  @Post(':userId/invitation/resend')
  @HttpCode(HttpStatus.OK)
  @Permissions('member:invite')
  @ApiOperation({ summary: 'Send a fresh invitation link (the previous one stops working)' })
  resend(@OrgId() organizationId: string, @UuidParam('userId') userId: string, @Req() req: Request) {
    return this.invitations.resend(organizationId, actor(req), userId);
  }

  @Delete(':userId/invitation')
  @Permissions('member:invite')
  @ApiOperation({ summary: 'Revoke a pending invitation (removes the not-yet-joined seat)' })
  revoke(@OrgId() organizationId: string, @UuidParam('userId') userId: string, @Req() req: Request) {
    return this.invitations.revoke(organizationId, actor(req), userId);
  }

  @Delete(':userId')
  @Permissions('member:remove')
  @ApiOperation({ summary: 'Remove the member from the organization (their account is kept)' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'LAST_OWNER' })
  remove(@OrgId() organizationId: string, @UuidParam('userId') userId: string, @Req() req: Request) {
    return this.users.remove(organizationId, actor(req), userId);
  }
}
