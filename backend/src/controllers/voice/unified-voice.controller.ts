import type { Request, Response } from 'express';
import { pathParam } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { UnifiedVoiceService } from '#app/services/voice/unified-voice.service.js';

function resolveOrgId(req: Request): string {
  return req.params.organizationId ? pathParam(req, 'organizationId') : req.membership!.organizationId;
}

export class UnifiedVoiceController {
  constructor(private readonly voices: UnifiedVoiceService) {}

  upload = async (req: Request, res: Response): Promise<void> => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const created = await this.voices.saveVoiceAsset(resolveOrgId(req), {
      file: req.file,
      voiceName: typeof body.voiceName === 'string' ? body.voiceName : undefined,
      voiceType: body.voiceType === 'Customized' || body.voiceType === 'Cloned' ? body.voiceType : 'Recorded',
      language: typeof body.language === 'string' ? body.language : undefined,
      duration: body.duration ? Number(body.duration) : undefined,
      sampleRate: body.sampleRate ? Number(body.sampleRate) : undefined,
      bitRate: body.bitRate ? Number(body.bitRate) : undefined,
      noiseLevel: typeof body.noiseLevel === 'string' ? body.noiseLevel : undefined,
      qualityScore: body.qualityScore ? Number(body.qualityScore) : undefined,
      emotion: typeof body.emotion === 'string' ? body.emotion : undefined,
    });
    return reply(res, 201, created);
  };

  record = async (req: Request, res: Response): Promise<void> => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const created = await this.voices.saveVoiceAsset(resolveOrgId(req), {
      file: req.file,
      voiceName: typeof body.voiceName === 'string' ? body.voiceName : undefined,
      voiceType: 'Recorded',
      language: typeof body.language === 'string' ? body.language : undefined,
      duration: body.duration ? Number(body.duration) : undefined,
      sampleRate: body.sampleRate ? Number(body.sampleRate) : undefined,
      bitRate: body.bitRate ? Number(body.bitRate) : undefined,
      noiseLevel: typeof body.noiseLevel === 'string' ? body.noiseLevel : undefined,
      qualityScore: body.qualityScore ? Number(body.qualityScore) : undefined,
      emotion: typeof body.emotion === 'string' ? body.emotion : undefined,
    });
    return reply(res, 201, created);
  };

  list = async (req: Request, res: Response): Promise<void> => {
    return reply(
      res,
      200,
      await this.voices.list(resolveOrgId(req), {
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        voiceType: typeof req.query.voiceType === 'string' ? req.query.voiceType : undefined,
        language: typeof req.query.language === 'string' ? req.query.language : undefined,
        page: req.query.page ? Number(req.query.page) : undefined,
        pageSize: req.query.pageSize ? Number(req.query.pageSize) : undefined,
      }),
    );
  };

  get = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.voices.get(resolveOrgId(req), pathParam(req, 'id')));

  update = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.voices.update(resolveOrgId(req), pathParam(req, 'id'), req.body));

  remove = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.voices.remove(resolveOrgId(req), pathParam(req, 'id')));

  clone = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.voices.cloneVoice(resolveOrgId(req), pathParam(req, 'id')));

  assignAgent = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.voices.assignToAgents(resolveOrgId(req), pathParam(req, 'id'), req.body));

  activity = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.voices.activity(resolveOrgId(req)));

  streamAudio = async (req: Request, res: Response): Promise<void> => {
    const organizationId = resolveOrgId(req);
    const id = pathParam(req, 'id');
    await this.voices.get(organizationId, id);
    const stored = await this.voices.getAudioBuffer(organizationId, id);
    if (!stored) {
      res.status(404).json({ message: 'Audio file is not available for this recording.', code: 'AUDIO_NOT_FOUND' });
      return;
    }
    res.setHeader('Content-Type', stored.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${stored.fileName}"`);
    res.send(stored.buffer);
  };
}
