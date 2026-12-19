import { pathParam, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { ConversationQueryDto, HistoryQueryDto } from '#app/dto/voice/call-query.dto.js';
import { VoiceHistoryService } from '#app/services/voice/voice-history.service.js';

export class VoiceHistoryController {
  constructor(private readonly service: VoiceHistoryService) {}

  sessions = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const q = validatedQuery<ConversationQueryDto>(req);
    return reply(res, 200, await this.service.sessions(org, q));
  };

  session = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.service.session(org, id));
  };

  transcript = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res.set('Content-Type', 'text/plain; charset=utf-8').set('Cache-Control', 'private, no-store'), 200, await this.service.transcript(org, id, false));
  };

  recordings = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const q = validatedQuery<HistoryQueryDto>(req);
    return reply(res, 200, await this.service.recordings(org, q));
  };

  summary = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    return reply(res, 200, await this.service.totals(org));
  };

  download = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res.set('Content-Type', 'text/plain; charset=utf-8').set('Cache-Control', 'private, no-store'), 200, await this.service.transcript(org, id, true));
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.service.remove(org, id));
  };
}
