import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { OrgId } from '#shared/controllers/decorators/org-param.js';
import { AgentVoiceSettingsDto } from '../models/dto/agent-voice.dto.js';
import { LibraryQueryDto } from '../models/dto/library.dto.js';
import { SpeechDto } from '../models/dto/speech.dto.js';
import { toVoiceHttpException } from '../services/exceptions/voice-http.exception.js';
import { VoiceAgentBrainService } from '../services/voice-agent-brain.service.js';
import { VoiceAgentVoiceService } from '../services/voice-agent-voice.service.js';
import { VoiceLibraryService } from '../services/voice-library.service.js';
import { VoiceSpeechService } from '../services/voice-speech.service.js';
import { callerOf, requestSignal, SynthesisThrottle } from './http.js';

/**
 * The compact Voice AI API: generate speech, list voices, set an agent's voice settings, and check
 * the agent brain. Each call delegates to the same services as the full Voice Platform routes.
 * Cloning is `POST voice/clone` (VoiceClonesController); agent replies are `POST voice/agents/:agentId/respond`.
 */
@ApiTags('voice')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('organizations/:organizationId/voice')
export class VoiceAiController {
  constructor(
    private readonly speech: VoiceSpeechService,
    private readonly library: VoiceLibraryService,
    private readonly agents: VoiceAgentVoiceService,
    private readonly brain: VoiceAgentBrainService,
  ) {}

  @Post('generate')
  @HttpCode(200)
  @SynthesisThrottle()
  @Permissions('voice:create')
  @ApiOperation({ summary: 'Text to speech as JSON: { audioUrl (data URL), duration (s), voiceId, … }. Give voiceId, profileId or agentId, and optionally language' })
  generate(@OrgId() organizationId: string, @Body() dto: SpeechDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.speech.generate(callerOf(organizationId), dto, requestSignal(req, res));
  }

  @Post('list')
  @HttpCode(200)
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Available voices, with the filters of GET voice/library in the body (search, providerKey, language, gender, category, page, pageSize …)' })
  async list(@OrgId() organizationId: string, @Body() q: LibraryQueryDto) {
    try {
      return await this.library.list(organizationId, callerOf(organizationId).userId, q);
    } catch (e) {
      throw toVoiceHttpException(e);
    }
  }

  @Post('settings')
  @HttpCode(200)
  @Permissions('voice:create')
  @ApiOperation({ summary: "Set an agent's voice and its stability, similarity boost, style and speed; returns the agent_voice_settings row" })
  settings(@OrgId() organizationId: string, @Body() dto: AgentVoiceSettingsDto) {
    return this.agents.applySettings(callerOf(organizationId), dto);
  }

  @Get('brain')
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Agent brain status: language model provider, model, and whether it is installed and reachable' })
  brainStatus() {
    return this.brain.status();
  }
}
