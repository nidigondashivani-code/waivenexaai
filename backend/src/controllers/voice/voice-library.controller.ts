import { pathParam, validatedQuery, currentUser, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { FavoriteDto, LibraryQueryDto, VoiceDetailQueryDto } from '#app/dto/voice/library.dto.js';
import { toVoiceHttpException } from '#app/services/voice/exceptions/voice-http.exception.js';
import { VoiceLibraryService } from '#app/services/voice/voice-library.service.js';
import { callerOf } from '#app/helpers/voice/http.js';

export class VoiceLibraryController {
  constructor(private readonly library: VoiceLibraryService) {}

  /** Voice library (also at /library/search): search, filters (provider, language, gender, age, accent, category, quality, tag, favorite), pagination; ?refresh=true re-syncs */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedQuery<LibraryQueryDto>(req);
    try {
      return reply(res, 200, await this.library.list(organizationId, callerOf(organizationId).userId, q));
    } catch (e) {
      throw toVoiceHttpException(e);
    }
  };

  /** Filter values present in the library */
  facets = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.library.facets(organizationId));
  };

  /** Re-sync every live provider (bypasses the cache) */
  refresh = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.library.refreshAll(organizationId));
  };

  /** One voice by library id or provider voice id (?live=true re-reads it from the provider) */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const voiceId = pathParam(req, 'voiceId');
    const q = validatedQuery<VoiceDetailQueryDto>(req);
    try {
      return reply(res, 200, await this.library.get(organizationId, callerOf(organizationId).userId, voiceId, !!q.live));
    } catch (e) {
      throw toVoiceHttpException(e);
    }
  };

  favorite = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const user = currentUser(req);
    const voiceId = pathParam(req, 'voiceId');
    const dto = validatedBody<FavoriteDto>(req);
    return reply(res, 200, await this.library.favorite(organizationId, user.id, voiceId, dto.favorite));
  };
}
