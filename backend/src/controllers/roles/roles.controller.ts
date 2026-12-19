import { pathParam, validatedBody, currentActor, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { AssignRoleDto, CreateRoleDto, DuplicateRoleDto, RoleMembersQueryDto, UpdateRoleDto } from '#app/dto/roles/role.dto.js';
import { RolesService } from '#app/services/roles/roles.service.js';

export class RolesController {
  constructor(private readonly roles: RolesService) {}

  /** System roles (read-only) and custom roles, with permissions and member counts */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.roles.list(organizationId));
  };

  /** Create a custom role */
  create = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<CreateRoleDto>(req);
    const actor = currentActor(req);
    return reply(res, 201, await this.roles.create(organizationId, dto, actor));
  };

  /** A system role (OWNER, ADMIN, MANAGER, MEMBER, VIEWER) with its permissions */
  getSystem = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const key = pathParam(req, 'roleKey');
    return reply(res, 200, await this.roles.getSystem(organizationId, key));
  };

  /** Members whose base role is this system role */
  systemMembers = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const key = pathParam(req, 'roleKey');
    const q = validatedQuery<RoleMembersQueryDto>(req);
    return reply(res, 200, await this.roles.systemMembers(organizationId, key, q));
  };

  /** A custom role */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'roleId');
    return reply(res, 200, await this.roles.get(organizationId, id));
  };

  /** Update a custom role (name, description, colour, permissions) */
  update = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'roleId');
    const dto = validatedBody<UpdateRoleDto>(req);
    const actor = currentActor(req);
    return reply(res, 200, await this.roles.update(organizationId, id, dto, actor));
  };

  /** Copy a custom role (permissions, description and colour) */
  duplicate = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'roleId');
    const dto = validatedBody<DuplicateRoleDto>(req);
    const actor = currentActor(req);
    return reply(res, 201, await this.roles.duplicate(organizationId, id, dto.name, actor));
  };

  /** Delete a custom role (it is removed from every member) */
  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'roleId');
    return reply(res, 200, await this.roles.remove(organizationId, id));
  };

  /** Members assigned this custom role */
  members = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'roleId');
    const q = validatedQuery<RoleMembersQueryDto>(req);
    return reply(res, 200, await this.roles.members(organizationId, id, q));
  };

  /** Assign the role to members */
  assign = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'roleId');
    const dto = validatedBody<AssignRoleDto>(req);
    const actor = currentActor(req);
    return reply(res, 201, await this.roles.assign(organizationId, id, dto.userIds, actor));
  };

  /** Take the role away from a member */
  unassign = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'roleId');
    const userId = pathParam(req, 'userId');
    const actor = currentActor(req);
    return reply(res, 200, await this.roles.unassign(organizationId, id, userId, actor));
  };
}
