import { pathParam, validatedQuery, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { CloneListQueryDto, ClonePreviewDto, CreateCloneDto, RetryCloneDto, UpdateCloneDto, type UploadedSample } from '#app/dto/voice/clone.dto.js';
import { VoiceClonesService } from '#app/services/voice/voice-clones.service.js';
import { VoiceSpeechService } from '#app/services/voice/voice-speech.service.js';
import { audioResponse, callerOf, requestSignal } from '#app/helpers/voice/http.js';

/** Samples stay in memory (never written to disk) and go straight to the provider. */

/** Voice cloning. Served at `voice/clones` and, for the web app, at `voice/cloning`. */
export class VoiceClonesController {
  constructor(
    private readonly clones: VoiceClonesService,
    private readonly speech: VoiceSpeechService,
  ) {}

  /** Whether cloning is available (provider, plan features, consent policy, sample limits) */
  capabilities = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.clones.capabilities(organizationId));
  };

  /** Cloned voices (private clones: creator and shared users only) */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedQuery<CloneListQueryDto>(req);
    return reply(res, 200, await this.clones.list(callerOf(organizationId), q));
  };

  /** Create an instant clone from audio samples (multipart `files`, with name and description); speaker consent is required. Also POST voice/clone */
  create = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<CreateCloneDto>(req);
    const files = req.files as UploadedSample[] | undefined;
    return reply(res, 201, await this.clones.create(callerOf(organizationId), dto, files));
  };

  /** One clone with its status and progress */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'cloneId');
    return reply(res, 200, await this.clones.get(callerOf(organizationId), id));
  };

  /** Rename, describe (synced to the provider) or share a clone */
  update = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'cloneId');
    const dto = validatedBody<UpdateCloneDto>(req);
    return reply(res, 200, await this.clones.update(callerOf(organizationId), id, dto));
  };

  /** Retry a failed clone with new samples (samples are not retained) */
  retry = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'cloneId');
    const dto = validatedBody<RetryCloneDto>(req);
    const files = req.files as UploadedSample[] | undefined;
    return reply(res, 200, await this.clones.retry(callerOf(organizationId), id, dto, files));
  };

  /** Hear a ready clone */
  preview = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'cloneId');
    const dto = validatedBody<ClonePreviewDto>(req);
    const caller = callerOf(organizationId);
    const voiceId = await this.clones.voiceOf(caller, id);
    return reply(res, 200, audioResponse(res, await this.speech.preview(caller, { voiceId, text: dto.text }, requestSignal(req, res))));
  };

  /** Delete a clone here and at the provider */
  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'cloneId');
    return reply(res, 200, await this.clones.remove(callerOf(organizationId), id));
  };
}
