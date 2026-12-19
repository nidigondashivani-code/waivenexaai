import { pathParam, validatedQuery, currentMembership, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { ApiKeysService } from '#app/services/api-keys/apikeys.service.js';
import { CreateApiKeyDto, ListApiKeysQueryDto, UpdateApiKeyDto } from '#app/dto/api-keys/api-key.dto.js';

const org = (organizationId: string) => ({ organizationId, kind: 'ORGANIZATION' as const });

export class ApiKeysController {
  constructor(private readonly keys: ApiKeysService) {}

  /** List organization API keys (search, status filter, sort, paginate) */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<ListApiKeysQueryDto>(req);
    return reply(res, 200, await this.keys.list(org(organizationId), query));
  };

  /** Scopes you can grant to a key (your own permissions), grouped by module */
  scopes = async (req: Request, res: Response): Promise<void> => {
    const membership = currentMembership(req);
    return reply(res, 200, await this.keys.scopes(membership));
  };

  /** Create an organization API key. The raw key is returned once in `key`. */
  create = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const membership = currentMembership(req);
    const dto = validatedBody<CreateApiKeyDto>(req);
    return reply(res, 201, await this.keys.create(org(organizationId), membership, dto));
  };

  /** API key details (never includes the secret) */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'apiKeyId');
    return reply(res, 200, await this.keys.get(org(organizationId), id));
  };

  /** Daily requests and errors for the last 30 days, plus the most recent requests */
  usage = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'apiKeyId');
    return reply(res, 200, await this.keys.usage(org(organizationId), id));
  };

  /** Rename, change scopes or expiry */
  update = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const membership = currentMembership(req);
    const id = pathParam(req, 'apiKeyId');
    const dto = validatedBody<UpdateApiKeyDto>(req);
    return reply(res, 200, await this.keys.update(org(organizationId), membership, id, dto));
  };

  /** Issue a new secret with the same settings; the old secret stops working immediately */
  regenerate = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const membership = currentMembership(req);
    const id = pathParam(req, 'apiKeyId');
    return reply(res, 200, await this.keys.regenerate(org(organizationId), membership, id));
  };

  /** Deactivate a key (kept for its history, rejected from now on) */
  revoke = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'apiKeyId');
    return reply(res, 200, await this.keys.revoke(org(organizationId), id));
  };

  /** Delete a key and its usage history */
  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'apiKeyId');
    return reply(res, 200, await this.keys.remove(org(organizationId), id));
  };
}
