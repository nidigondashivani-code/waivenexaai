import { Body, Controller, Get, HttpCode, Post, Query, Req, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { GenerationsQueryDto, UsageQueryDto } from '../models/dto/generation.dto.js';
import { PreviewDto, SpeechDto } from '../models/dto/speech.dto.js';
import { VoiceGenerationsService } from '../services/voice-generations.service.js';
import { VoiceSpeechService } from '../services/voice-speech.service.js';
import { VoiceUsageService } from '../services/voice-usage.service.js';
import { expressSink } from '../services/utils/stream-sink.js';
import { audioResponse, callerOf, requestSignal, SynthesisThrottle } from './http.js';

/**
 * Speech endpoints. Audio responses are binary (`audio/mpeg` by default) with X-Voice-* metering
 * headers; `stream` uses chunked transfer and starts playing as soon as the provider produces audio.
 */
@ApiTags('voice')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('organizations/:organizationId/voice')
export class VoiceSpeechController {
  constructor(
    private readonly speech: VoiceSpeechService,
    private readonly usage: VoiceUsageService,
    private readonly generationsService: VoiceGenerationsService,
  ) {}

  @Post('preview')
  @HttpCode(200)
  @SynthesisThrottle()
  @Permissions('voice:read')
  @ApiProduces('audio/mpeg')
  @ApiOperation({ summary: "Preview a voice: the provider's hosted sample (free), or custom text / settings / profile" })
  async preview(@OrgId() organizationId: string, @Body() dto: PreviewDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return audioResponse(res, await this.speech.preview(callerOf(organizationId), dto, requestSignal(req, res)));
  }

  @Post('preview/stream')
  @HttpCode(200)
  @SynthesisThrottle()
  @Permissions('voice:read')
  @ApiProduces('audio/mpeg')
  @ApiOperation({ summary: 'Streaming preview (lowest latency): synthesizes the sample text and streams it' })
  async previewStream(@OrgId() organizationId: string, @Body() dto: PreviewDto, @Req() req: Request, @Res() res: Response) {
    await this.speech.previewStream(callerOf(organizationId), dto, expressSink(req, res));
  }

  @Post(['text-to-speech', 'tts'])
  @HttpCode(200)
  @SynthesisThrottle()
  @Permissions('voice:create')
  @ApiProduces('audio/mpeg')
  @ApiOperation({ summary: 'Text-to-speech: complete audio for text of any length up to VOICE_TTS_MAX_CHARS (retried on transient failures)' })
  async textToSpeech(@OrgId() organizationId: string, @Body() dto: SpeechDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    return audioResponse(res, await this.speech.synthesize(callerOf(organizationId), dto, { signal: requestSignal(req, res) }));
  }

  @Post('stream')
  @HttpCode(200)
  @SynthesisThrottle()
  @Permissions('voice:create')
  @ApiProduces('audio/mpeg')
  @ApiOperation({ summary: 'Low-latency streaming speech (chunked); closing the connection cancels it. Trailer X-Voice-Status reports complete or error:<code>' })
  async stream(@OrgId() organizationId: string, @Body() dto: SpeechDto, @Req() req: Request, @Res() res: Response) {
    await this.speech.stream(callerOf(organizationId), dto, expressSink(req, res));
  }

  @Post('speech')
  @HttpCode(200)
  @SynthesisThrottle()
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Speech for the web app: JSON with the audio inline (data URL), or `simulated` when no provider is live' })
  async speechJson(@OrgId() organizationId: string, @Body() dto: SpeechDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.speech.speech(callerOf(organizationId), dto, requestSignal(req, res));
  }

  @Get('generations')
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Generated audio metadata: agent, user, provider, voice, duration, characters, size, timings, cost' })
  generations(@OrgId() organizationId: string, @Query() q: GenerationsQueryDto) {
    return this.usage.list(organizationId, q);
  }

  @Get('generations/:generationId')
  @Permissions('voice:read')
  generation(@OrgId() organizationId: string, @UuidParam('generationId') id: string) {
    return this.generationsService.get(organizationId, id);
  }

  @Get('generations/:generationId/audio')
  @Permissions('voice:read')
  @ApiProduces('audio/mpeg')
  @ApiOperation({ summary: 'Stored audio of a generation (VOICE_AUDIO_STORAGE=local)' })
  async generationAudio(@OrgId() organizationId: string, @UuidParam('generationId') id: string, @Res({ passthrough: true }) res: Response) {
    const { body, generation: g } = await this.generationsService.audio(organizationId, id);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return new StreamableFile(body, { type: g.contentType, length: g.sizeBytes || undefined, disposition: `inline; filename="${g.id}.mp3"` });
  }

  @Get('usage')
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Voice usage analytics: requests, characters, voices, providers, generation and streaming time, success / failure rate, estimated cost' })
  usageSummary(@OrgId() organizationId: string, @Query() q: UsageQueryDto) {
    return this.usage.summary(organizationId, q.range ?? '30d', { agentId: q.agentId, providerId: q.providerId });
  }
}
