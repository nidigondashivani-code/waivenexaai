import { Body, Controller, Get, HttpCode, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Permissions } from '../../common/decorators/permissions.decorator.js';
import { OrgId, UuidParam } from '../../foundation/shared/org-param.js';
import { AgentListQueryDto, AgentVoiceConfigDto, AgentVoiceTestDto } from '../dto/agent-voice.dto.js';
import { AgentPreviewDto, AgentSpeechDto } from '../dto/speech.dto.js';
import { VoiceAgentVoiceService } from '../services/voice-agent-voice.service.js';
import { VoiceSpeechService } from '../services/voice-speech.service.js';
import { expressSink } from '../utils/stream-sink.js';
import { audioResponse, callerOf, requestSignal, SynthesisThrottle } from './http.js';

/** Voice agents (AI voice employees) and their voice: directory, selection, preview, speech and test. */
@ApiTags(':agentId/voice')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('organizations/:organizationId/voice/agents')
export class VoiceAgentsController {
  constructor(
    private readonly agents: VoiceAgentVoiceService,
    private readonly speech: VoiceSpeechService,
  ) {}

  @Get()
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Voice agents with their voice profile and call statistics: search, status, template, department, profile; pagination' })
  list(@OrgId() organizationId: string, @Query() q: AgentListQueryDto) {
    return this.agents.list(organizationId, q);
  }

  @Get(':agentId')
  @Permissions('voice:read')
  @ApiOperation({ summary: 'One voice agent' })
  getAgent(@OrgId() organizationId: string, @UuidParam('agentId') agentId: string) {
    return this.agents.get(organizationId, agentId);
  }

  @Get(':agentId/voice')
  @Permissions('voice:read')
  @ApiOperation({ summary: "The agent's provider, voice, profile and settings" })
  get(@OrgId() organizationId: string, @UuidParam('agentId') agentId: string) {
    return this.agents.getConfig(organizationId, agentId);
  }

  @Put(':agentId/voice')
  @Permissions('voice:create')
  @ApiOperation({ summary: "Save the agent's voice: link a profile, or pick a provider voice and settings" })
  set(@OrgId() organizationId: string, @UuidParam('agentId') agentId: string, @Body() dto: AgentVoiceConfigDto) {
    return this.agents.setConfig(callerOf(organizationId), agentId, dto);
  }

  @Post(':agentId/voice/preview')
  @HttpCode(200)
  @SynthesisThrottle()
  @Permissions('voice:read')
  @ApiProduces('audio/mpeg')
  async preview(@OrgId() organizationId: string, @UuidParam('agentId') agentId: string, @Body() dto: AgentPreviewDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return audioResponse(res, await this.speech.preview(callerOf(organizationId), { agentId, text: dto.text }, requestSignal(req, res)));
  }

  @Post(':agentId/voice/test')
  @HttpCode(200)
  @SynthesisThrottle()
  @Permissions('voice:create')
  @ApiOperation({ summary: "Speak the agent's greeting, measure it and store the result as the agent's voice test" })
  test(@OrgId() organizationId: string, @UuidParam('agentId') agentId: string, @Body() dto: AgentVoiceTestDto) {
    return this.agents.test(callerOf(organizationId), agentId, dto);
  }

  @Post(':agentId/speech')
  @HttpCode(200)
  @SynthesisThrottle()
  @Permissions('voice:create')
  @ApiProduces('audio/mpeg')
  @ApiOperation({ summary: 'Generate speech with the agent voice (usage attributed to the agent)' })
  async generate(@OrgId() organizationId: string, @UuidParam('agentId') agentId: string, @Body() dto: AgentSpeechDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return audioResponse(res, await this.speech.synthesize(callerOf(organizationId), { ...dto, agentId }, { signal: requestSignal(req, res) }));
  }

  @Post(':agentId/speech/stream')
  @HttpCode(200)
  @SynthesisThrottle()
  @Permissions('voice:create')
  @ApiProduces('audio/mpeg')
  async stream(@OrgId() organizationId: string, @UuidParam('agentId') agentId: string, @Body() dto: AgentSpeechDto, @Req() req: Request, @Res() res: Response) {
    await this.speech.stream(callerOf(organizationId), { ...dto, agentId }, expressSink(req, res));
  }
}
