import { pathParam, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { SearchQueryDto } from '#app/dto/search/search.dto.js';
import { SearchService } from '#app/services/search/search.service.js';

export class SearchController {
  constructor(private readonly search: SearchService) {}

  /** Global search across users, teams, departments, API keys, workspaces, webhooks, integrations, files and custom roles */
  run = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<SearchQueryDto>(req);
    const membership = req.membership!;
    return reply(res, 200, await this.search.search(organizationId, query, { permissions: membership.permissions, userId: membership.userId }));
  };
}
