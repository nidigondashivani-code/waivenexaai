import { pathParam, validatedQuery, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { CreateProfileDto, ProfileListQueryDto, TestProfileDto, TestUnsavedProfileDto, UpdateProfileDto } from '#app/dto/voice/profile.dto.js';
import { VoiceProfilesService } from '#app/services/voice/voice-profiles.service.js';
import { VoiceSpeechService } from '#app/services/voice/voice-speech.service.js';
import { audioResponse, callerOf, requestSignal } from '#app/helpers/voice/http.js';

export class VoiceProfilesController {
  constructor(
    private readonly profiles: VoiceProfilesService,
    private readonly speech: VoiceSpeechService,
  ) {}

  /** Voice profiles (provider, voice, language, stability, similarity, style, speaker boost …) */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedQuery<ProfileListQueryDto>(req);
    return reply(res, 200, await this.profiles.list(organizationId, q));
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<CreateProfileDto>(req);
    return reply(res, 201, await this.profiles.create(organizationId, callerOf(organizationId).userId, dto));
  };

  /** Hear a profile before saving it: a voice with settings (nothing is stored but the generation record) */
  testUnsaved = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<TestUnsavedProfileDto>(req);
    // Always synthesized (never the hosted sample): the point is to hear these settings.
    return reply(res, 200, audioResponse(res, await this.speech.preview(callerOf(organizationId), { ...dto, settings: dto.settings ?? {} }, requestSignal(req, res))));
  };

  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.profiles.get(organizationId, id));
  };

  /** Update a profile (settings are merged) */
  update = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    const dto = validatedBody<UpdateProfileDto>(req);
    return reply(res, 200, await this.profiles.update(organizationId, id, dto));
  };

  /** Same as PUT (the web app patches) */
  patch = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    const dto = validatedBody<UpdateProfileDto>(req);
    return reply(res, 200, await this.profiles.update(organizationId, id, dto));
  };

  duplicate = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 201, await this.profiles.duplicate(organizationId, callerOf(organizationId).userId, id));
  };

  makeDefault = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.profiles.makeDefault(organizationId, id));
  };

  /** Hear the profile (optionally with unsaved settings) */
  test = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    const dto = validatedBody<TestProfileDto>(req);
    const caller = callerOf(organizationId);
    return reply(res, 200, audioResponse(res, await this.speech.preview(caller, { profileId: id, text: dto.text, settings: dto.settings }, requestSignal(req, res))));
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'id');
    return reply(res, 200, await this.profiles.remove(organizationId, id));
  };
}
