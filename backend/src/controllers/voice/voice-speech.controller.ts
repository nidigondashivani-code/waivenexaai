import { StreamedFile } from '#app/helpers/streamed-file.js';
import { pathParam, validatedBody, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { GenerationsQueryDto, UsageQueryDto } from '#app/dto/voice/generation.dto.js';
import { PreviewDto, SpeechDto } from '#app/dto/voice/speech.dto.js';
import { VoiceGenerationsService } from '#app/services/voice/voice-generations.service.js';
import { VoiceSpeechService } from '#app/services/voice/voice-speech.service.js';
import { VoiceUsageService } from '#app/services/voice/voice-usage.service.js';
import { expressSink } from '#app/utils/voice/stream-sink.js';
import { audioResponse, callerOf, requestSignal } from '#app/helpers/voice/http.js';

/**
 * Speech endpoints. Audio responses are binary (`audio/mpeg` by default) with X-Voice-* metering
 * headers; `stream` uses chunked transfer and starts playing as soon as the provider produces audio.
 */
export class VoiceSpeechController {
  constructor(
    private readonly speech: VoiceSpeechService,
    private readonly usage: VoiceUsageService,
    private readonly generationsService: VoiceGenerationsService,
  ) {}

  /** Preview a voice: the provider's hosted sample (free), or custom text / settings / profile */
  preview = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<PreviewDto>(req);
    return reply(res, 200, audioResponse(res, await this.speech.preview(callerOf(organizationId), dto, requestSignal(req, res))));
  };

  /** Streaming preview (lowest latency): synthesizes the sample text and streams it */
  previewStream = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<PreviewDto>(req);
    await this.speech.previewStream(callerOf(organizationId), dto, expressSink(req, res));
  };

  /** Text-to-speech: complete audio for text of any length up to VOICE_TTS_MAX_CHARS (retried on transient failures) */
  textToSpeech = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<SpeechDto>(req);
    return reply(res, 200, audioResponse(res, await this.speech.synthesize(callerOf(organizationId), dto, { signal: requestSignal(req, res) })));
  };

  /** Low-latency streaming speech (chunked); closing the connection cancels it. Trailer X-Voice-Status reports complete or error:<code> */
  stream = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<SpeechDto>(req);
    await this.speech.stream(callerOf(organizationId), dto, expressSink(req, res));
  };

  /** Speech for the web app: JSON with the audio inline (data URL), or `simulated` when no provider is live */
  speechJson = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<SpeechDto>(req);
    return reply(res, 200, await this.speech.speech(callerOf(organizationId), dto, requestSignal(req, res), { browserPreview: true }));
  };

  /** Generated audio metadata: agent, user, provider, voice, duration, characters, size, timings, cost */
  generations = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedQuery<GenerationsQueryDto>(req);
    return reply(res, 200, await this.usage.list(organizationId, q));
  };

  generation = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'generationId');
    return reply(res, 200, await this.generationsService.get(organizationId, id));
  };

  /** Stored audio of a generation (VOICE_AUDIO_STORAGE=local) */
  generationAudio = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'generationId');
    const { body, generation: g } = await this.generationsService.audio(organizationId, id);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return reply(res, 200, new StreamedFile(body, { type: g.contentType, length: g.sizeBytes || undefined, disposition: `inline; filename="${g.id}.mp3"` }));
  };

  /** Voice usage analytics: requests, characters, voices, providers, generation and streaming time, success / failure rate, estimated cost */
  usageSummary = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedQuery<UsageQueryDto>(req);
    return reply(res, 200, await this.usage.summary(organizationId, q.range ?? '30d', { agentId: q.agentId, providerId: q.providerId }));
  };
}
