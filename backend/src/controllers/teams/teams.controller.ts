import { pathParam, validatedQuery, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { AddTeamMembersDto, CreateTeamDto, ListTeamsQueryDto, SetTeamMembersDto, UpdateTeamDto } from '#app/dto/teams/team.dto.js';
import { TeamsService } from '#app/services/teams/teams.service.js';

export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  /** List teams (search, filter by department or member, sort, paginate) */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<ListTeamsQueryDto>(req);
    return reply(res, 200, await this.teams.list(organizationId, query));
  };

  /** Create a team */
  create = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<CreateTeamDto>(req);
    return reply(res, 201, await this.teams.create(organizationId, dto));
  };

  /** Team with its members */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'teamId');
    return reply(res, 200, await this.teams.get(organizationId, id));
  };

  /** Update name, description, department, manager (and optionally the member list) */
  update = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'teamId');
    const dto = validatedBody<UpdateTeamDto>(req);
    return reply(res, 200, await this.teams.update(organizationId, id, dto));
  };

  /** Replace the member list (the manager always stays a member) */
  setMembers = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'teamId');
    const dto = validatedBody<SetTeamMembersDto>(req);
    return reply(res, 200, await this.teams.setMembers(organizationId, id, dto.userIds));
  };

  /** Add members (existing members are kept) */
  addMembers = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'teamId');
    const dto = validatedBody<AddTeamMembersDto>(req);
    return reply(res, 201, await this.teams.addMembers(organizationId, id, dto.userIds));
  };

  /** Remove a member (not the manager) */
  removeMember = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'teamId');
    const userId = pathParam(req, 'userId');
    return reply(res, 200, await this.teams.removeMember(organizationId, id, userId));
  };

  /** Delete a team (its members stay in the organization) */
  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'teamId');
    return reply(res, 200, await this.teams.remove(organizationId, id));
  };
}
