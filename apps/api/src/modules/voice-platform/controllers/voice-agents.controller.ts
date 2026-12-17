import { Body, Controller, Delete, Patch, Get, HttpCode, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { AgentListQueryDto, AgentRespondDto, AgentVoiceConfigDto, AgentVoiceTestDto } from '../models/dto/agent-voice.dto.js';
import { AgentPreviewDto, AgentSpeechDto } from '../models/dto/speech.dto.js';
import { AgentDraftsService } from '../services/agent-drafts.service.js';
import { VoiceAgentBrainService } from '../services/voice-agent-brain.service.js';
import { VoiceAgentVoiceService } from '../services/voice-agent-voice.service.js';
import { VoiceSpeechService } from '../services/voice-speech.service.js';
import { expressSink } from '../services/utils/stream-sink.js';
import { audioResponse, callerOf, LlmThrottle, requestSignal, SynthesisThrottle } from './http.js';

/** Voice agents (AI voice employees) and their voice: directory, selection, preview, speech and test. */
@ApiTags(':agentId/voice')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller('organizations/:organizationId/voice/agents')
export class VoiceAgentsController {
  constructor(
    private readonly drafts: AgentDraftsService,
    private readonly agents: VoiceAgentVoiceService,
    private readonly speech: VoiceSpeechService,
    private readonly brain: VoiceAgentBrainService,
  ) {}

  @Get()
  @Permissions('voice:read')
  @ApiOperation({ summary: 'Voice agents with their voice profile and call statistics: search, status, template, department, profile; pagination' })
  list(@OrgId() organizationId: string, @Query() q: AgentListQueryDto) {
    return this.agents.list(organizationId, q);
  }

  @Post()
  @Permissions('voice:create')
  create(@OrgId() organizationId: string, @Body() input: unknown) {
    return this.drafts.save(callerOf(organizationId), input);
  }

  @Patch(':agentId')
  @Permissions('voice:create')
  update(@OrgId() organizationId: string, @UuidParam('agentId') agentId: string, @Body() input: unknown) {
    return this.drafts.save(callerOf(organizationId), input, agentId);
  }

  @Post(':agentId/test')
  @Permissions('voice:create')
  simulate(@OrgId() org: string, @UuidParam('agentId') id: string, @Body() input: unknown) {
    return this.drafts.simulate(org, id, input);
  }

  @Get(':agentId/readiness')
  @Permissions('voice:read')
  readiness(@OrgId() org: string, @UuidParam('agentId') id: string) {
    return this.drafts.readiness(org, id);
  }

  @Post(':agentId/duplicate')
  @Permissions('voice:create')
  duplicate(@OrgId() org: string, @UuidParam('agentId') id: string) {
    return this.drafts.duplicate(callerOf(org), id);
  }

  @Post(':agentId/publish')
  @HttpCode(200)
  @Permissions('voice:publish')
  publish(@OrgId() org: string, @UuidParam('agentId') id: string) {
    return this.drafts.changeStatus(org, id, true);
  }

  @Post(':agentId/pause')
  @HttpCode(200)
  @Permissions('voice:publish')
  pause(@OrgId() org: string, @UuidParam('agentId') id: string) {
    return this.drafts.changeStatus(org, id, false);
  }

  @Delete(':agentId')
  @Permissions('voice:delete')
  remove(@OrgId() organizationId: string, @UuidParam('agentId') agentId: string) {
    return this.drafts.remove(organizationId, agentId);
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

  @Post(':agentId/respond')
  @HttpCode(200)
  @LlmThrottle()
  @Permissions('voice:create')
  @ApiOperation({ summary: "One conversation turn: the user's message → the agent's reply (language model) → the reply spoken in the agent's voice. Stateless: send earlier turns in `history`" })
  respond(@OrgId() organizationId: string, @UuidParam('agentId') agentId: string, @Body() dto: AgentRespondDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.brain.respond(callerOf(organizationId), agentId, dto, requestSignal(req, res));
  }

  @Post(':agentId/respond/stream')
  @HttpCode(200)
  @LlmThrottle()
  @Permissions('voice:create')
  @ApiProduces('application/x-ndjson')
  @ApiOperation({
    summary: 'Streamed conversation turn (lowest latency): NDJSON events — text deltas as the model writes, each sentence spoken as soon as it is complete, then done with timings. Closing the connection cancels it',
  })
  async respondStream(@OrgId() organizationId: string, @UuidParam('agentId') agentId: string, @Body() dto: AgentRespondDto, @Req() req: Request, @Res() res: Response) {
    const sink = expressSink(req, res);
    const line = (event: object) => sink.write(Buffer.from(`${JSON.stringify(event)}\n`));
    try {
      await this.brain.respondStream(
        callerOf(organizationId),
        agentId,
        dto,
        async (event) => {
          if (!sink.started) sink.start('application/x-ndjson; charset=utf-8', {});
          await line(event);
        },
        sink.signal,
      );
      sink.end();
    } catch (e) {
      if (!sink.started) throw e; // nothing sent yet: an ordinary HTTP error
      if (sink.signal.aborted) return sink.destroy();
      await line({ type: 'error', status: 500, code: 'INTERNAL_ERROR', message: 'The reply stream failed.' }).catch(() => undefined);
      sink.end();
    }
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
