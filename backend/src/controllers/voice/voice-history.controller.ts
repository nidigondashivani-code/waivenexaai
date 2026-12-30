import { pathParam, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { ConversationQueryDto, HistoryQueryDto } from '#app/dto/voice/call-query.dto.js';
import { VoiceHistoryService } from '#app/services/voice/voice-history.service.js';

import { callerOf } from '#app/helpers/voice/http.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import type { VoiceAgentBrainService } from '#app/services/voice/voice-agent-brain.service.js';

export class VoiceHistoryController {
  constructor(private readonly service: VoiceHistoryService, private readonly brain: VoiceAgentBrainService) {}

  analyze = async (req: Request, res: Response) => {
    const org = pathParam(req, 'organizationId');
    const session = await this.service.session(org, pathParam(req, 'id'));
    if (!session.agent || !session.endedAt || !session.turns.length)
      throw voiceError(409, 'NO_TRANSCRIPT', 'Choose a finished agent conversation with a transcript.');
    const controller = new AbortController();
    res.once('close', () => { if (!res.writableEnded) controller.abort(); });
    res.setHeader('Cache-Control', 'no-store');
    return reply(res, 200, await this.brain.analyze(callerOf(org), session.agent.id, session.turns, controller.signal));
  };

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
