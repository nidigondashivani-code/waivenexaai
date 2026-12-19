import { BadRequestException } from '#app/utils/http-exceptions.js';
import { pathParam, validatedQuery, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { sendCsv } from '#app/utils/csv.js';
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
} from '#app/dto/users/users.dto.js';
import { InvitationsService } from '#app/services/users/invitations.service.js';
import { actorFrom } from '#app/utils/users/member-policy.js';
import { UsersService } from '#app/services/users/users.service.js';

const actor = (req: Request) => actorFrom(req.membership!);

interface UploadedCsv {
  buffer: Buffer;
  size: number;
  originalname: string;
}

export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly invitations: InvitationsService,
  ) {}

  /** List members (search name/email; filter by status, role, department, team, custom role; sort; paginate) */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<ListUsersQueryDto>(req);
    return reply(res, 200, await this.users.list(organizationId, query));
  };

  /** Download the member directory as CSV (same filters as the list) */
  export = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<ExportUsersQueryDto>(req);
    sendCsv(res, `members-${new Date().toISOString().slice(0, 10)}.csv`, await this.users.exportCsv(organizationId, query));
  };

  /** Create a user (new account, or add an existing account) as an ACTIVE member */
  create = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<CreateUserDto>(req);
    return reply(res, 201, await this.invitations.create(organizationId, actor(req), dto));
  };

  /** Invite someone by email (7-day link). They join as INVITED until they accept. */
  invite = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<InviteUserDto>(req);
    return reply(res, 201, await this.invitations.invite(organizationId, actor(req), dto));
  };

  /** Bulk-invite from CSV (max 500 rows). Returns a result per row. */
  import = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<ImportUsersDto>(req);
    const file = req.file as UploadedCsv | undefined;
    const csv = file ? file.buffer.toString('utf8') : dto.csv;
    if (!csv?.trim()) throw new BadRequestException({ message: 'Attach a CSV file', code: 'CSV_EMPTY' });
    return reply(res, 200, await this.invitations.importCsv(organizationId, actor(req), csv));
  };

  /** Deactivate several members; returns a result per user */
  bulkDeactivate = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<BulkUserIdsDto>(req);
    return reply(res, 200, await this.users.bulkDeactivate(organizationId, actor(req), dto.userIds));
  };

  /** Member detail: department, teams, custom roles, permission overrides, workspaces, invitation */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = pathParam(req, 'userId');
    return reply(res, 200, await this.users.get(organizationId, userId));
  };

  /** Edit name, phone, job title and department */
  update = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = pathParam(req, 'userId');
    const dto = validatedBody<UpdateUserDto>(req);
    return reply(res, 200, await this.users.update(organizationId, actor(req), userId, dto));
  };

  /** Change the base role (never above your own; the last owner keeps the role) */
  changeRole = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = pathParam(req, 'userId');
    const dto = validatedBody<ChangeRoleDto>(req);
    return reply(res, 200, await this.users.changeRole(organizationId, actor(req), userId, dto.role));
  };

  /** Replace the custom roles assigned to the member */
  setRoles = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = pathParam(req, 'userId');
    const dto = validatedBody<SetCustomRolesDto>(req);
    return reply(res, 200, await this.users.setCustomRoles(organizationId, actor(req), userId, dto.roleIds));
  };

  /** Replace the teams the member belongs to */
  setTeams = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = pathParam(req, 'userId');
    const dto = validatedBody<SetTeamsDto>(req);
    return reply(res, 200, await this.users.setTeams(organizationId, actor(req), userId, dto.teamIds));
  };

  /** Deactivate: the member keeps their seat but loses access */
  deactivate = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = pathParam(req, 'userId');
    return reply(res, 200, await this.users.deactivate(organizationId, actor(req), userId));
  };

  /** Reactivate a deactivated member */
  reactivate = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = pathParam(req, 'userId');
    return reply(res, 200, await this.users.reactivate(organizationId, actor(req), userId));
  };

  /** Email the member a single-use password reset link */
  passwordReset = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = pathParam(req, 'userId');
    return reply(res, 200, await this.users.sendPasswordReset(organizationId, actor(req), userId));
  };

  /** Send a fresh invitation link (the previous one stops working) */
  resend = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = pathParam(req, 'userId');
    return reply(res, 200, await this.invitations.resend(organizationId, actor(req), userId));
  };

  /** Revoke a pending invitation (removes the not-yet-joined seat) */
  revoke = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = pathParam(req, 'userId');
    return reply(res, 200, await this.invitations.revoke(organizationId, actor(req), userId));
  };

  /** Remove the member from the organization (their account is kept) */
  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = pathParam(req, 'userId');
    return reply(res, 200, await this.users.remove(organizationId, actor(req), userId));
  };
}
