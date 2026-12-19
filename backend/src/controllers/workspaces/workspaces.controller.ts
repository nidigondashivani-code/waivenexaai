import { pathParam, validatedBody, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import {
  AddWorkspaceMembersDto,
  CreateWorkspaceDto,
  ListWorkspacesQueryDto,
  UpdateWorkspaceDto,
  UpdateWorkspaceMemberDto,
  UpdateWorkspaceSettingsDto
} from '#app/dto/workspaces/workspace.dto.js';
import { WorkspacesService } from '#app/services/workspaces/workspaces.service.js';

export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  /** Create a workspace (ADMIN or OWNER of the organization). The creator becomes its admin. */
  create = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<CreateWorkspaceDto>(req);
    return reply(res, 201, await this.workspaces.create(organizationId, req.membership?.userId ?? null, dto));
  };

  /** List workspaces in the organization (optionally ?status=ACTIVE|ARCHIVED&search=) */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<ListWorkspacesQueryDto>(req);
    return reply(res, 200, await this.workspaces.list(organizationId, query));
  };

  /** Workspace with its settings */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'workspaceId');
    return reply(res, 200, await this.workspaces.get(organizationId, id));
  };

  /** Rename, change slug or description */
  update = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'workspaceId');
    const dto = validatedBody<UpdateWorkspaceDto>(req);
    return reply(res, 200, await this.workspaces.update(organizationId, id, dto));
  };

  /** Archive (hidden from the switcher; data kept) */
  archive = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'workspaceId');
    return reply(res, 200, await this.workspaces.archive(organizationId, id));
  };

  /** Restore an archived workspace */
  restore = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'workspaceId');
    return reply(res, 200, await this.workspaces.restore(organizationId, id));
  };

  /** Permanently delete a workspace (members and settings are removed; files are kept unassigned) */
  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'workspaceId');
    return reply(res, 200, await this.workspaces.remove(organizationId, id));
  };

  // ── Members ──────────────────────────────────────────────────────────────
  /** Workspace members and their workspace role */
  members = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'workspaceId');
    return reply(res, 200, await this.workspaces.members(organizationId, id));
  };

  /** Add active organization members (already-present people are skipped) */
  addMembers = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'workspaceId');
    const dto = validatedBody<AddWorkspaceMembersDto>(req);
    return reply(res, 201, await this.workspaces.addMembers(organizationId, id, req.membership?.userId ?? null, dto.userIds, dto.role));
  };

  /** Change a member's workspace role */
  updateMember = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'workspaceId');
    const userId = pathParam(req, 'userId');
    const dto = validatedBody<UpdateWorkspaceMemberDto>(req);
    return reply(res, 200, await this.workspaces.updateMember(organizationId, id, userId, dto.role));
  };

  /** Remove someone from the workspace */
  removeMember = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'workspaceId');
    const userId = pathParam(req, 'userId');
    return reply(res, 200, await this.workspaces.removeMember(organizationId, id, userId));
  };

  // ── Settings / preferences ───────────────────────────────────────────────
  /** Workspace settings (time zone / language overrides, colour, icon, preferences) */
  getSettings = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'workspaceId');
    return reply(res, 200, await this.workspaces.getSettings(organizationId, id));
  };

  /** Partially update settings; `preferences` is merged (null removes a key) */
  updateSettings = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'workspaceId');
    const dto = validatedBody<UpdateWorkspaceSettingsDto>(req);
    return reply(res, 200, await this.workspaces.updateSettings(organizationId, id, dto));
  };
}
