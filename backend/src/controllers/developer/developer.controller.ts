import { pathParam, currentMembership, validatedQuery, currentUser, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { ApiKeysService } from '#app/services/api-keys/apikeys.service.js';
import { ListApiKeysQueryDto } from '#app/dto/api-keys/api-key.dto.js';
import { DeveloperService } from '#app/services/developer/developer.service.js';
import { CreateOAuthAppDto, CreatePersonalTokenDto, ListApiLogsQueryDto, UpdateOAuthAppDto } from '#app/dto/developer/developer.dto.js';

const personal = (organizationId: string, userId: string) => ({ organizationId, kind: 'PERSONAL' as const, userId });

export class DeveloperController {
  constructor(
    private readonly developer: DeveloperService,
    private readonly keys: ApiKeysService,
  ) {}

  /** Base URLs, docs links, authentication headers and developer counters */
  overview = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const membership = currentMembership(req);
    return reply(res, 200, await this.developer.overview(organizationId, membership.userId));
  };

  /** API requests made with keys and tokens (filter by method, status class, key, path, time) */
  logs = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<ListApiLogsQueryDto>(req);
    return reply(res, 200, await this.developer.logs(organizationId, query));
  };

  // ── Personal access tokens (always the caller's own) ───────────────────────

  /** Your personal access tokens in this organization */
  tokens = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = currentUser(req).id;
    const query = validatedQuery<ListApiKeysQueryDto>(req);
    return reply(res, 200, await this.keys.list(personal(organizationId, userId), query));
  };

  /** Scopes you can put on a token (your own permissions), grouped by module */
  tokenScopes = async (req: Request, res: Response): Promise<void> => {
    const membership = currentMembership(req);
    return reply(res, 200, await this.keys.scopes(membership));
  };

  /** Create a personal access token. It acts as you, capped by its scopes; returned once in `key`. */
  createToken = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = currentUser(req).id;
    const membership = currentMembership(req);
    const dto = validatedBody<CreatePersonalTokenDto>(req);
    return reply(res, 201, await this.keys.create(personal(organizationId, userId), membership, dto));
  };

  /** Revoke one of your tokens (rejected from now on) */
  revokeToken = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = currentUser(req).id;
    const id = pathParam(req, 'tokenId');
    return reply(res, 200, await this.keys.revoke(personal(organizationId, userId), id));
  };

  /** Delete one of your tokens */
  deleteToken = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = currentUser(req).id;
    const id = pathParam(req, 'tokenId');
    return reply(res, 200, await this.keys.remove(personal(organizationId, userId), id));
  };

  // ── OAuth apps ──────────────────────────────────────────────────────────────

  /** OAuth apps registered by the organization */
  oauthApps = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.developer.listOAuthApps(organizationId));
  };

  /** Register an OAuth app. The client secret is returned once in `clientSecret`. */
  createOAuthApp = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const membership = currentMembership(req);
    const dto = validatedBody<CreateOAuthAppDto>(req);
    return reply(res, 201, await this.developer.createOAuthApp(organizationId, membership, dto));
  };

  /** OAuth app details (never includes the secret) */
  oauthApp = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'appId');
    return reply(res, 200, await this.developer.getOAuthApp(organizationId, id));
  };

  /** Change name, description, homepage, redirect URIs or scopes */
  updateOAuthApp = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const membership = currentMembership(req);
    const id = pathParam(req, 'appId');
    const dto = validatedBody<UpdateOAuthAppDto>(req);
    return reply(res, 200, await this.developer.updateOAuthApp(organizationId, membership, id, dto));
  };

  /** Issue a new client secret (returned once); the old one stops working */
  rotateOAuthSecret = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'appId');
    return reply(res, 200, await this.developer.rotateOAuthSecret(organizationId, id));
  };

  /** Delete an OAuth app */
  deleteOAuthApp = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'appId');
    return reply(res, 200, await this.developer.deleteOAuthApp(organizationId, id));
  };
}
