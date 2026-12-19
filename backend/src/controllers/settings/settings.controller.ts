import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { pathParam, validatedBody } from '#app/helpers/request.js';
import { SettingsService } from '#app/services/settings/settings.service.js';
import { UpdateAiSettingsDto } from '#app/dto/settings/ai-settings.dto.js';

export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  /** Models, tones and allowed ranges for the AI defaults form */
  options = async (_req: Request, res: Response): Promise<void> => {
    return reply(res, 200, this.settings.options());
  };

  /** AI defaults every AI module inherits (model, temperature, tone, prompt, guardrails…) */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.settings.getAi(organizationId));
  };

  /** Partially update the AI defaults */
  update = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<UpdateAiSettingsDto>(req);
    return reply(res, 200, await this.settings.updateAi(organizationId, dto));
  };

  /** Restore the platform AI defaults */
  reset = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.settings.resetAi(organizationId));
  };
}
