import type { Request, Response } from 'express';
import type { UpdateOrganizationDto } from '#app/dto/organization-management/org-management.dto.js';
import type { CreateOrganizationDto } from '#app/dto/organizations/organization.dto.js';
import { success } from '#app/helpers/envelope.js';
import { currentMembership, currentUser, pathParam, validatedBody } from '#app/helpers/request.js';
import type { OrganizationProfileService } from '#app/services/organization-management/organization-profile.service.js';
import type { OrganizationsService } from '#app/services/organizations/organizations.service.js';

/** /api/organizations */
export class OrganizationsApiController {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly profile: OrganizationProfileService,
  ) {}

  /** The caller becomes the owner. Refuses a name that is already in use. */
  create = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    const dto = validatedBody<CreateOrganizationDto>(req);
    await this.organizations.assertNameAvailable(dto.name);
    success(res, 201, 'Organization created.', await this.organizations.create(user.id, dto));
  };

  get = async (req: Request, res: Response): Promise<void> => {
    success(res, 200, 'Organization.', await this.organizations.get(pathParam(req, 'organizationId'), currentMembership(req).role));
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<UpdateOrganizationDto>(req);
    success(res, 200, 'Organization updated.', await this.profile.update(pathParam(req, 'organizationId'), currentMembership(req).role, dto));
  };
}
