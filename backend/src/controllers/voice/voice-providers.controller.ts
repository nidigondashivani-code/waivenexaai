import { pathParam, validatedQuery, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { ProviderApiKeyDto, ProviderStatusQueryDto, RegisterProviderDto, TestProviderDto, UpdateProviderDto } from '#app/dto/voice/provider.dto.js';
import { VoiceProvidersService } from '#app/services/voice/voice-providers.service.js';

export class VoiceProvidersController {
  constructor(private readonly providers: VoiceProvidersService) {}

  /** Registered voice providers (keys masked) and the provider catalog */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.providers.list(organizationId));
  };

  /** Health of every provider: last known, or live checks with ?live=true */
  status = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedQuery<ProviderStatusQueryDto>(req);
    return reply(res, 200, await this.providers.status(organizationId, q.live === 'true' || q.live === '1'));
  };

  /** Live health check of every provider (latency, quota); same body as GET status?live=true */
  healthAll = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.providers.status(organizationId, true));
  };

  /** Test a provider connection (default provider; optionally a candidate key, not saved) */
  testDefault = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<TestProviderDto>(req);
    return reply(res, 200, await this.providers.test(organizationId, dto.provider, dto));
  };

  /** Register a provider (optionally with its API key, stored encrypted) */
  register = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<RegisterProviderDto>(req);
    return reply(res, 201, await this.providers.register(organizationId, dto));
  };

  /** One provider (id or key) */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.providers.get(organizationId, id));
  };

  /** Configure models, output format, base URL, timeout and prices */
  update = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    const dto = validatedBody<UpdateProviderDto>(req);
    return reply(res, 200, await this.providers.update(organizationId, id, dto));
  };

  /** Store or rotate the API key (encrypted), then test it and sync voices */
  putKey = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    const dto = validatedBody<ProviderApiKeyDto>(req);
    return reply(res, 200, await this.providers.putKey(organizationId, id, dto));
  };

  /** Remove the stored API key (the platform key, if any, applies again) */
  deleteKey = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.providers.deleteKey(organizationId, id));
  };

  /** Test the connection with the stored key */
  test = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.providers.test(organizationId, id));
  };

  /** Live health check (latency, quota) */
  health = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.providers.health(organizationId, id));
  };

  enable = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.providers.setEnabled(organizationId, id, true));
  };

  disable = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.providers.setEnabled(organizationId, id, false));
  };

  makeDefault = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.providers.makeDefault(organizationId, id));
  };

  /** Sync the provider's voices into the library (bypasses the cache) */
  sync = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.providers.sync(organizationId, id));
  };

  /** Remove a provider and its synced voices */
  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.providers.remove(organizationId, id));
  };
}
