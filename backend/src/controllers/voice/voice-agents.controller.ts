import { pathParam, validatedQuery, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { AgentListQueryDto, AgentRespondDto, AgentVoiceConfigDto, AgentVoiceTestDto } from '#app/dto/voice/agent-voice.dto.js';
import { AgentPreviewDto, AgentSpeechDto } from '#app/dto/voice/speech.dto.js';
import { AgentDraftsService } from '#app/services/voice/agent-drafts.service.js';
import { VoiceAgentBrainService } from '#app/services/voice/voice-agent-brain.service.js';
import { VoiceAgentVoiceService } from '#app/services/voice/voice-agent-voice.service.js';
import { VoiceSpeechService } from '#app/services/voice/voice-speech.service.js';
import { expressSink } from '#app/utils/voice/stream-sink.js';
import { audioResponse, callerOf, requestSignal } from '#app/helpers/voice/http.js';

/** Voice agents (AI voice employees) and their voice: directory, selection, preview, speech and test. */
export class VoiceAgentsController {
  constructor(
    private readonly drafts: AgentDraftsService,
    private readonly agents: VoiceAgentVoiceService,
    private readonly speech: VoiceSpeechService,
    private readonly brain: VoiceAgentBrainService,
  ) {}

  /** Voice agents with their voice profile and call statistics: search, status, template, department, profile; pagination */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedQuery<AgentListQueryDto>(req);
    return reply(res, 200, await this.agents.list(organizationId, q));
  };

  summary = async (req: Request, res: Response): Promise<void> => {
    return reply(res, 200, await this.agents.summary(pathParam(req, 'organizationId')));
  };

  options = async (req: Request, res: Response): Promise<void> => {
    return reply(res, 200, await this.agents.options(pathParam(req, 'organizationId'), validatedQuery<AgentListQueryDto>(req)));
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const input: unknown = req.body;
    return reply(res, 201, await this.drafts.save(callerOf(organizationId), input));
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const agentId = pathParam(req, 'agentId');
    const input: unknown = req.body;
    return reply(res, 200, await this.drafts.save(callerOf(organizationId), input, agentId));
  };

  simulate = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'agentId');
    const input: unknown = req.body;
    return reply(res, 201, await this.drafts.simulate(org, id, input));
  };

  readiness = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'agentId');
    return reply(res, 200, await this.drafts.readiness(org, id));
  };

  duplicate = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'agentId');
    return reply(res, 201, await this.drafts.duplicate(callerOf(org), id));
  };

  publish = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'agentId');
    return reply(res, 200, await this.drafts.changeStatus(org, id, true));
  };

  pause = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'agentId');
    return reply(res, 200, await this.drafts.changeStatus(org, id, false));
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const agentId = pathParam(req, 'agentId');
    return reply(res, 200, await this.drafts.remove(organizationId, agentId));
  };

  /** One voice agent */
  getAgent = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const agentId = pathParam(req, 'agentId');
    return reply(res, 200, await this.agents.get(organizationId, agentId));
  };

  /** The agent's provider, voice, profile and settings */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const agentId = pathParam(req, 'agentId');
    return reply(res, 200, await this.agents.getConfig(organizationId, agentId));
  };

  /** Save the agent's voice: link a profile, or pick a provider voice and settings */
  set = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const agentId = pathParam(req, 'agentId');
    const dto = validatedBody<AgentVoiceConfigDto>(req);
    return reply(res, 200, await this.agents.setConfig(callerOf(organizationId), agentId, dto));
  };

  preview = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const agentId = pathParam(req, 'agentId');
    const dto = validatedBody<AgentPreviewDto>(req);
    return reply(res, 200, audioResponse(res, await this.speech.preview(callerOf(organizationId), { agentId, text: dto.text }, requestSignal(req, res))));
  };

  /** Speak the agent's greeting, measure it and store the result as the agent's voice test */
  test = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const agentId = pathParam(req, 'agentId');
    const dto = validatedBody<AgentVoiceTestDto>(req);
    return reply(res, 200, await this.agents.test(callerOf(organizationId), agentId, dto));
  };

  /** One conversation turn: the user's message → the agent's reply (language model) → the reply spoken in the agent's voice. Stateless: send earlier turns in `history` */
  respond = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const agentId = pathParam(req, 'agentId');
    const dto = validatedBody<AgentRespondDto>(req);
    return reply(res, 200, await this.brain.respond(callerOf(organizationId), agentId, dto, requestSignal(req, res)));
  };

  /** Streamed conversation turn (lowest latency): NDJSON events — text deltas as the model writes, each sentence spoken as soon as it is complete, then done with timings. Closing the connection cancels it */
  respondStream = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const agentId = pathParam(req, 'agentId');
    const dto = validatedBody<AgentRespondDto>(req);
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
  };

  /** Generate speech with the agent voice (usage attributed to the agent) */
  generate = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const agentId = pathParam(req, 'agentId');
    const dto = validatedBody<AgentSpeechDto>(req);
    return reply(res, 200, audioResponse(res, await this.speech.synthesize(callerOf(organizationId), { ...dto, agentId }, { signal: requestSignal(req, res) })));
  };

  stream = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const agentId = pathParam(req, 'agentId');
    const dto = validatedBody<AgentSpeechDto>(req);
    await this.speech.stream(callerOf(organizationId), { ...dto, agentId }, expressSink(req, res));
  };
}
