import { pathParam, validatedBody, currentActor, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { CreatePermissionDto, RemoveOverrideQueryDto, SetOverrideDto, UpdateMatrixDto, UpdatePermissionDto } from '#app/dto/permissions/permission.dto.js';
import { PermissionsService } from '#app/services/permissions/permissions.service.js';

export class PermissionsController {
  constructor(private readonly permissions: PermissionsService) {}

  /** Permission catalog: system permissions and custom permissions, grouped by module */
  catalog = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.permissions.getCatalog(organizationId));
  };

  /** Roles × permissions matrix (system roles are read-only) */
  matrix = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.permissions.matrix(organizationId));
  };

  /** Bulk-update custom-role cells of the matrix */
  updateMatrix = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<UpdateMatrixDto>(req);
    const actor = currentActor(req);
    return reply(res, 200, await this.permissions.updateMatrix(organizationId, dto.changes, actor));
  };

  /** Custom permissions of the organization (with the number of roles using each) */
  listCustom = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.permissions.listCustom(organizationId));
  };

  /** Create a custom permission ("<resource>:<action>", must not be a system key) */
  create = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<CreatePermissionDto>(req);
    return reply(res, 201, await this.permissions.create(organizationId, dto));
  };

  /** Rename / regroup a custom permission (the key is immutable) */
  update = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'permissionId');
    const dto = validatedBody<UpdatePermissionDto>(req);
    return reply(res, 200, await this.permissions.update(organizationId, id, dto));
  };

  /** Delete a custom permission (removed from every role and override) */
  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'permissionId');
    return reply(res, 200, await this.permissions.remove(organizationId, id));
  };

  /** A member's effective permissions, each with its sources (base role, custom role, ALLOW, DENY) */
  effective = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = pathParam(req, 'userId');
    return reply(res, 200, await this.permissions.effective(organizationId, userId));
  };

  /** Set an ALLOW / DENY override for a member (not the owner) */
  setOverride = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = pathParam(req, 'userId');
    const dto = validatedBody<SetOverrideDto>(req);
    const actor = currentActor(req);
    return reply(res, 200, await this.permissions.setOverride(organizationId, userId, dto, actor));
  };

  /** Remove an override (`?permission=<key>`) */
  removeOverride = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = pathParam(req, 'userId');
    const q = validatedQuery<RemoveOverrideQueryDto>(req);
    const actor = currentActor(req);
    return reply(res, 200, await this.permissions.removeOverride(organizationId, userId, q.permission, actor));
  };
}
