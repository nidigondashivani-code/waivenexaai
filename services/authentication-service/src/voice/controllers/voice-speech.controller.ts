import { Body, Controller, Get, HttpCode, Post, Query, Req, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../common/http/pagination.js';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { OrgId, UuidParam } from '../../foundation/shared/org-param.js';
import { PreviewDto, SpeechDto } from '../dto/speech.dto.js';
import { voiceError } from '../exceptions/voice-http.exception.js';
import { VoiceAudioStorage } from '../services/voice-audio-storage.service.js';
import { VoiceSpeechService } from '../services/voice-speech.service.js';
import { VoiceUsageService, type UsageRange } from '../services/voice-usage.service.js';
import { expressSink } from '../utils/stream-sink.js';
import { generationView } from '../utils/views.js';
import { audioResponse, callerOf, requestSignal, SynthesisThrottle } from './http.js';

class GenerationsQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID()
  agentId?: string;

  @IsOptional() @IsUUID()
  voiceId?: string;

  @IsOptional() @IsIn(['tts', 'stream', 'preview', 'test'])
  kind?: string;

  @IsOptional() @IsIn(['succeeded', 'failed', 'cancelled'])
  status?: string;
}

class UsageQueryDto {
  @IsOptional() @IsIn(['24h', '7d', '30d', '90d'])
  range?: UsageRange;

  @IsOptional() @IsUUID()
  agentId?: string;

  @IsOptional() @IsString()
  providerId?: string;
}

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
    private readonly storage: VoiceAudioStorage,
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
    const target = await this.speech.resolve(organizationId, dto);
    await this.speech.stream(callerOf(organizationId), { ...dto, text: dto.text || this.speech.sampleText(target) }, expressSink(req, res), { kind: 'PREVIEW' });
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
  async generation(@OrgId() organizationId: string, @UuidParam('generationId') id: string) {
    const g = await this.usage.find(organizationId, id);
    if (!g) throw voiceError(404, 'VOICE_GENERATION_NOT_FOUND', 'Generation not found.');
    return generationView(g);
  }

  @Get('generations/:generationId/audio')
  @Permissions('voice:read')
  @ApiProduces('audio/mpeg')
  @ApiOperation({ summary: 'Stored audio of a generation (VOICE_AUDIO_STORAGE=local)' })
  async generationAudio(@OrgId() organizationId: string, @UuidParam('generationId') id: string, @Res({ passthrough: true }) res: Response) {
    const g = await this.usage.find(organizationId, id);
    if (!g) throw voiceError(404, 'VOICE_GENERATION_NOT_FOUND', 'Generation not found.');
    const body = g.storageKey ? await this.storage.get(g.storageKey) : null;
    if (!body) throw voiceError(404, 'VOICE_AUDIO_NOT_STORED', 'The audio of this generation was not kept (VOICE_AUDIO_STORAGE).');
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
