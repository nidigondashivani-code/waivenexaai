import { pathParam, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { VoiceListQueryDto } from '#app/dto/voice/list.dto.js';
import { VoicePresetsService } from '#app/services/voice/voice-presets.service.js';
import type { VoiceChangerService } from '#app/services/voice/voice-changer.service.js';

export class VoicePresetsController {
  constructor(
    private readonly service: VoicePresetsService,
    private readonly changer?: VoiceChangerService,
  ) {}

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

  exportPreset = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.service.exportPreset(pathParam(req, 'organizationId'), pathParam(req, 'id')));

  importPreset = async (req: Request, res: Response): Promise<void> =>
    reply(res, 201, await this.service.importPreset(pathParam(req, 'organizationId'), req.body));

  uploadAudio = async (req: Request, res: Response): Promise<void> =>
    reply(res, 201, await this.changer!.uploadAudio(pathParam(req, 'organizationId'), req.file));

  analyzeAudio = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.changer!.analyzeAudio(pathParam(req, 'organizationId'), req.body));

  generatePreview = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.changer!.generatePreview(pathParam(req, 'organizationId'), req.body));

  testConversation = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.changer!.testConversation(pathParam(req, 'organizationId'), req.body));

  listAgents = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.changer!.listAgents(pathParam(req, 'organizationId')));

  assignPreset = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.changer!.assignPresetToAgents(pathParam(req, 'organizationId'), pathParam(req, 'id'), req.body));

  unassignAgent = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.changer!.removePresetFromAgent(pathParam(req, 'organizationId'), pathParam(req, 'agentId')));

  activity = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.changer!.activity(pathParam(req, 'organizationId')));
}
