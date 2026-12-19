import { pathParam } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { VoiceOptionsService } from '#app/services/voice/voice-options.service.js';

export class VoiceOptionsController {
  constructor(private readonly service: VoiceOptionsService) {}

  settings = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    return reply(res, 200, await this.service.get(org));
  };

  save = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const body: unknown = req.body;
    return reply(res, 200, await this.service.save(org, body, false));
  };

  clear = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    return reply(res, 201, await this.service.clear(org));
  };

  config = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    return reply(res, 200, await this.service.config(org));
  };

  saveConfig = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const body: unknown = req.body;
    return reply(res, 200, await this.service.save(org, body, true));
  };
}
