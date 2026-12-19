import { currentUser, validatedBody, pathParam } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { CreateOrganizationDto } from '#app/dto/organizations/organization.dto.js';
import { OrganizationsService } from '#app/services/organizations/organizations.service.js';

export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  /** Register an organization; the caller becomes OWNER */
  create = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    const dto = validatedBody<CreateOrganizationDto>(req);
    return reply(res, 201, await this.organizations.create(user.id, dto));
  };

  /** Organizations I belong to */
  list = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    return reply(res, 200, await this.organizations.listForUser(user.id));
  };

  /** Get one organization (members only) */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.organizations.get(organizationId, req.membership!.role));
  };
}
