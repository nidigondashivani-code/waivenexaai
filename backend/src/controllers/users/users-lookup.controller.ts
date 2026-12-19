import { pathParam, queryValue } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { UsersService } from '#app/services/users/users.service.js';

/** Lightweight people lookup for pickers in every module (active members only, max 50). */
export class UsersLookupController {
  constructor(private readonly users: UsersService) {}

  /** Search active members by name / email, or resolve ?ids=a,b */
  lookup = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const search = queryValue(req, 'search');
    const ids = queryValue(req, 'ids');
    return reply(res, 200, await this.users.lookup(organizationId, search, ids));
  };
}
