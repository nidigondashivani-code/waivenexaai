import type { Request, Response } from 'express';
import { pathParam, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { SetEnabledDto } from '#app/dto/voice/sector.dto.js';
import type { SwitchableKind } from '#app/repositories/voice/voice-sectors.repository.js';
import type { VoiceSectorsService } from '#app/services/voice/voice-sectors.service.js';

export class VoiceSectorsController {
  constructor(private readonly service: VoiceSectorsService) {}

  /** The departments the caller works in, with their agents, voices and knowledge sources */
  list = async (req: Request, res: Response): Promise<void> => {
    return reply(res, 200, await this.service.list(pathParam(req, 'organizationId')));
  };

  /** Owner only: switch an agent, voice profile, cloned voice or knowledge source on or off */
  setEnabled = (kind: SwitchableKind) => async (req: Request, res: Response): Promise<void> => {
    const { enabled } = validatedBody<SetEnabledDto>(req);
    return reply(res, 200, await this.service.setEnabled(pathParam(req, 'organizationId'), kind, pathParam(req, 'id'), enabled));
  };
}
