import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Query, Req, Res, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiProduces, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { CloneListQueryDto, ClonePreviewDto, CreateCloneDto, RetryCloneDto, UpdateCloneDto, type UploadedSample } from '../models/dto/clone.dto.js';
import { CLONE_LIMITS, VoiceClonesService } from '../services/voice-clones.service.js';
import { VoiceSpeechService } from '../services/voice-speech.service.js';
import { audioResponse, callerOf, requestSignal, SynthesisThrottle } from './http.js';

/** Samples stay in memory (never written to disk) and go straight to the provider. */
const SAMPLES = FilesInterceptor('files', CLONE_LIMITS.maxFiles, {
  limits: { fileSize: CLONE_LIMITS.maxFileBytes, files: CLONE_LIMITS.maxFiles, fields: 30, fieldSize: 64 * 1024 },
});

/** Voice cloning. Served at `voice/clones` and, for the web app, at `voice/cloning`. */
@ApiTags('voice')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('organizations/:organizationId/voice')
export class VoiceClonesController {
  constructor(
    private readonly clones: VoiceClonesService,
    private readonly speech: VoiceSpeechService,
  ) {}

  @Get(['clones/capabilities', 'cloning/capabilities'])
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Whether cloning is available (provider, plan features, consent policy, sample limits)' })
  capabilities(@OrgId() organizationId: string) {
    return this.clones.capabilities(organizationId);
  }

  @Get(['clones', 'cloning'])
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Cloned voices (private clones: creator and shared users only)' })
  list(@OrgId() organizationId: string, @Query() q: CloneListQueryDto) {
    return this.clones.list(callerOf(organizationId), q);
  }

  @Post(['clones', 'cloning', 'clone'])
  @Permissions('voice:clone')
  @UseInterceptors(SAMPLES)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Create an instant clone from audio samples (multipart `files`, with name and description); speaker consent is required. Also POST voice/clone' })
  create(@OrgId() organizationId: string, @Body() dto: CreateCloneDto, @UploadedFiles() files: UploadedSample[] | undefined) {
    return this.clones.create(callerOf(organizationId), dto, files);
  }

  @Get(['clones/:cloneId', 'cloning/:cloneId'])
  @Permissions('voice:read')
  @ApiOperation({ summary: 'One clone with its status and progress' })
  get(@OrgId() organizationId: string, @UuidParam('cloneId') id: string) {
    return this.clones.get(callerOf(organizationId), id);
  }

  @Patch(['clones/:cloneId', 'cloning/:cloneId'])
  @Permissions('voice:clone')
  @ApiOperation({ summary: 'Rename, describe (synced to the provider) or share a clone' })
  update(@OrgId() organizationId: string, @UuidParam('cloneId') id: string, @Body() dto: UpdateCloneDto) {
    return this.clones.update(callerOf(organizationId), id, dto);
  }

  @Post(['clones/:cloneId/retry', 'cloning/:cloneId/retry'])
  @HttpCode(200)
  @Permissions('voice:clone')
  @UseInterceptors(SAMPLES)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Retry a failed clone with new samples (samples are not retained)' })
  retry(@OrgId() organizationId: string, @UuidParam('cloneId') id: string, @Body() dto: RetryCloneDto, @UploadedFiles() files: UploadedSample[] | undefined) {
    return this.clones.retry(callerOf(organizationId), id, dto, files);
  }

  @Post(['clones/:cloneId/preview', 'cloning/:cloneId/preview'])
  @HttpCode(200)
  @SynthesisThrottle()
  @Permissions('voice:read')
  @ApiProduces('audio/mpeg')
  @ApiOperation({ summary: 'Hear a ready clone' })
  async preview(@OrgId() organizationId: string, @UuidParam('cloneId') id: string, @Body() dto: ClonePreviewDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const caller = callerOf(organizationId);
    const voiceId = await this.clones.voiceOf(caller, id);
    return audioResponse(res, await this.speech.preview(caller, { voiceId, text: dto.text }, requestSignal(req, res)));
  }

  @Delete(['clones/:cloneId', 'cloning/:cloneId'])
  @Permissions('voice:clone')
  @ApiOperation({ summary: 'Delete a clone here and at the provider' })
  remove(@OrgId() organizationId: string, @UuidParam('cloneId') id: string) {
    return this.clones.remove(callerOf(organizationId), id);
  }
}
