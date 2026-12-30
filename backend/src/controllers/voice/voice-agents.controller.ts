import { localAudio, whisperInput, localVoice, kokoro, transcribe } from '#app/services/voice/local-audio.js';
import { SentenceChunker } from '#app/utils/voice/sentence-chunker.js';
import { toSpokenText } from '#app/utils/voice/agent-prompt.js';
import { openPreview, previewFor, playPreview, previewReady } from '#app/services/voice/live-preview.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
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
import type { VoiceModels } from '#app/services/ai/llm/voice-models.js';
export class VoiceAgentsController {
  constructor(
    private readonly drafts: AgentDraftsService,
    private readonly agents: VoiceAgentVoiceService,
    private readonly speech: VoiceSpeechService,
    private readonly brain: VoiceAgentBrainService,
    private readonly models: VoiceModels,
  ) {}

  /** Voice agents with their voice profile and call statistics: search, status, template, department, profile; pagination */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedQuery<AgentListQueryDto>(req);
    return reply(res, 200, await this.agents.list(organizationId, q));
  };

  listModels = async (req: Request, res: Response) =>
    reply(res, 200, await this.models.list(pathParam(req, 'organizationId')));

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
  private async requirePreviewVoice(org: string, id: string) {
    if (localAudio()) {
      const agent = await this.agents.get(org, id);
      if (!agent.enabled) throw voiceError(409, 'AGENT_DISABLED', 'This agent is disabled.');
      localVoice(agent.languages.primary);
      return agent.languages.primary;
    }
    const config = await this.agents.getConfig(org, id, true);
    previewReady();
    if (!config.ready || config.provider?.key !== 'elevenlabs' || !config.profile?.enabled)
      throw voiceError(409, 'LIVE_VOICE', 'Choose an enabled voice profile and connect ElevenLabs first.');
  }

  startPreview = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'agentId');
    await this.requirePreviewVoice(org, id);
    res.setHeader('Cache-Control', 'no-store');
    const abort = new AbortController();
    res.once('close', () => { if (!res.writableEnded) abort.abort(); });
    return reply(res, 200, await openPreview(callerOf(org), id, abort.signal));
  };

  endPreview = async (req: Request, res: Response): Promise<void> => {
    previewFor(callerOf(pathParam(req, 'organizationId')), pathParam(req, 'agentId'), pathParam(req, 'sessionId')).close();
    return reply(res, 200, { success: true });
  };

  transcript = async (req: Request, res: Response) => {
    if (!whisperInput()) throw voiceError(409, 'LOCAL_AUDIO', 'Local speech recognition is disabled.');
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'agentId');
    const session = previewFor(callerOf(org), id, pathParam(req, 'sessionId'));
    if (session.busy) throw voiceError(409, 'LIVE_BUSY', 'Wait for this turn to end.');
    session.busy = true;
    try {
      const language = await this.requirePreviewVoice(org, id) ?? (await this.agents.get(org, id)).languages.primary;
      const pcm = Buffer.concat(session.frames.splice(0));
      const text = await transcribe(pcm, language, session.lifetime.signal);
      res.setHeader('Cache-Control','no-store');
      return reply(res, 200, { text });
    } finally { session.busy = false; }
  };

  previewTurn = async (req: Request, res: Response): Promise<void> => {
    const org = pathParam(req, 'organizationId');
    const id = pathParam(req, 'agentId');
    const caller = callerOf(org);
    const session = previewFor(caller, id, pathParam(req, 'sessionId'));
    if (session.busy) throw voiceError(409, 'LIVE_BUSY', 'Wait for the agent to finish.');
    session.busy = true;
    const abort = new AbortController();
    res.once('close', () => { if (!res.writableEnded) abort.abort(); });
    const signal = AbortSignal.any([abort.signal, session.lifetime.signal, AbortSignal.timeout(90000)]);
    const clear = () => { if (!session.source.closed) session.source.clearQueue(); };
    signal.addEventListener('abort', clear, { once: true });
    try {
      const localLanguage = await this.requirePreviewVoice(org, id);
      const dto = validatedBody<AgentRespondDto>(req);
      if (localLanguage) {
        const chunks = new SentenceChunker();
        let answer = '';
        const speak = async (sentence: string) => {
          const text = toSpokenText(sentence);
          if (!text) return;
          signal.throwIfAborted();
          const audio = await this.brain.meterLocalSpeech(caller, id, text.length, () => kokoro(text, localLanguage, signal));
          await playPreview(session, audio, signal);
        };
        await this.brain.respondStream(caller, id, { ...dto, language: localLanguage, speak: false }, async event => {
          if (event.type === 'text') for (const sentence of chunks.push(event.delta)) await speak(sentence);
          if (event.type === 'error') throw voiceError(event.status, event.code, event.message);
          if (event.type === 'done') {
            answer = event.reply;
            await speak(chunks.flush() ?? '');
          }
        }, signal);
        return reply(res, 200, { reply: answer });
      }
      const answer = await this.brain.respond(caller, id, { ...dto, speak: false }, signal);
      signal.throwIfAborted();
      const audio = await this.speech.synthesize(caller, { agentId: id, text: answer.reply, language: dto.language, outputFormat: 'mp3_44100_128' }, { signal, maxChars: 2500 });
      await playPreview(session, audio.audio, signal);
      return reply(res, 200, { reply: answer.reply });
    } finally {
      signal.removeEventListener('abort', clear);
      session.busy = false;
    }
  };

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
