import { pathParam, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { VoiceListQueryDto } from '#app/dto/voice/list.dto.js';
import { VoicePresetsService } from '#app/services/voice/voice-presets.service.js';

export class VoicePresetsController {
  constructor(private readonly service: VoicePresetsService) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const q = validatedQuery<VoiceListQueryDto>(req);
    return reply(res, 200, await this.service.list(org, q));
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const body: unknown = req.body;
    return reply(res, 201, await this.service.save(org, body));
  };

  edit = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    const body: unknown = req.body;
    return reply(res, 200, await this.service.save(org, body, id));
  };

  makeDefault = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 201, await this.service.save(org, { isDefault: true }, id));
  };

  duplicate = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 201, await this.service.duplicate(org, id));
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.service.remove(org, id));
  };
}
