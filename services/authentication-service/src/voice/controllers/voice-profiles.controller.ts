import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { OrgId, UuidParam } from '../../foundation/shared/org-param.js';
import { CreateProfileDto, ProfileListQueryDto, TestProfileDto, UpdateProfileDto } from '../dto/profile.dto.js';
import { VoiceProfilesService } from '../services/voice-profiles.service.js';
import { VoiceSpeechService } from '../services/voice-speech.service.js';
import { audioResponse, callerOf, requestSignal, SynthesisThrottle } from './http.js';

@ApiTags('voice')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('organizations/:organizationId/voice/profiles')
export class VoiceProfilesController {
  constructor(
    private readonly profiles: VoiceProfilesService,
    private readonly speech: VoiceSpeechService,
  ) {}

  @Get()
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Voice profiles (provider, voice, language, stability, similarity, style, speaker boost …)' })
  list(@OrgId() organizationId: string, @Query() q: ProfileListQueryDto) {
    return this.profiles.list(organizationId, q);
  }

  @Post()
  @Permissions('voice:create')
  create(@OrgId() organizationId: string, @Body() dto: CreateProfileDto) {
    return this.profiles.create(organizationId, callerOf(organizationId).userId, dto);
  }

  @Get(':id')
  @Permissions('voice:read')
  get(@OrgId() organizationId: string, @UuidParam('id') id: string) {
    return this.profiles.get(organizationId, id);
  }

  @Put(':id')
  @Permissions('voice:create')
  @ApiOperation({ summary: 'Update a profile (settings are merged)' })
  update(@OrgId() organizationId: string, @UuidParam('id') id: string, @Body() dto: UpdateProfileDto) {
    return this.profiles.update(organizationId, id, dto);
  }

  @Patch(':id')
  @Permissions('voice:create')
  @ApiOperation({ summary: 'Same as PUT (the web app patches)' })
  patch(@OrgId() organizationId: string, @UuidParam('id') id: string, @Body() dto: UpdateProfileDto) {
    return this.profiles.update(organizationId, id, dto);
  }

  @Post(':id/duplicate')
  @Permissions('voice:create')
  duplicate(@OrgId() organizationId: string, @UuidParam('id') id: string) {
    return this.profiles.duplicate(organizationId, callerOf(organizationId).userId, id);
  }

  @Post(':id/default')
  @HttpCode(200)
  @Permissions('voice:create')
  makeDefault(@OrgId() organizationId: string, @UuidParam('id') id: string) {
    return this.profiles.makeDefault(organizationId, id);
  }

  @Post(':id/test')
  @HttpCode(200)
  @SynthesisThrottle()
  @Permissions('voice:read')
  @ApiProduces('audio/mpeg')
  @ApiOperation({ summary: 'Hear the profile (optionally with unsaved settings)' })
  async test(@OrgId() organizationId: string, @UuidParam('id') id: string, @Body() dto: TestProfileDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const caller = callerOf(organizationId);
    return audioResponse(res, await this.speech.preview(caller, { profileId: id, text: dto.text, settings: dto.settings }, requestSignal(req, res)));
  }

  @Delete(':id')
  @Permissions('voice:delete')
  remove(@OrgId() organizationId: string, @UuidParam('id') id: string) {
    return this.profiles.remove(organizationId, id);
  }
}
