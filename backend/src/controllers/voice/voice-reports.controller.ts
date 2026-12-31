import { pathParam, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { VoiceCallsService } from '#app/services/voice/voice-calls.service.js';
import { VoiceDashboardService } from '#app/services/voice/voice-dashboard.service.js';
import { CallQueryDto } from '#app/dto/voice/call-query.dto.js';

export class VoiceReportsController {
  constructor(private readonly calls: VoiceCallsService, private readonly dashboard: VoiceDashboardService) {}

  overview = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    return reply(res, 200, await this.dashboard.load(org));
  };

  history = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const query = validatedQuery<CallQueryDto>(req);
    return reply(res, 200, await this.calls.list(org, query));
  };

  live = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    return reply(res, 200, await this.calls.live(org));
  };

  outbound = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const data: unknown = req.body;
    return reply(res, 201, await this.calls.outbound(org, data, req.membership?.userId));
  };

  bulkOutbound = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const data: unknown = req.body;
    return reply(res, 201, await this.calls.bulkOutbound(org, data, req.membership?.userId));
  };

  inbound = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const data: unknown = req.body;
    return reply(res, 201, await this.calls.inbound(org, data, req.membership?.userId));
  };

  transfer = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    const data: unknown = req.body;
    return reply(res, 201, await this.calls.transition(org, id, 'transfer', data, req.membership?.userId));
  };

  end = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 201, await this.calls.transition(org, id, 'end', undefined, req.membership?.userId));
  };

  retry = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 201, await this.calls.transition(org, id, 'retry', undefined, req.membership?.userId));
  };

  detail = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'callId');
    return reply(res, 200, await this.calls.detail(org, id));
  };
}
