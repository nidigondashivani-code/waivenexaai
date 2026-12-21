import { HttpException } from '#app/utils/http-exceptions.js';
import { LlmError, type ChatReply, type ChatRequest } from '#app/services/ai/llm/llm-provider.interface.js';
import { LlmService } from '#app/services/ai/llm/llm.service.js';
import { SettingsService } from '#app/services/settings/settings.service.js';
import { KnowledgeService } from '#app/services/knowledge/knowledge.service.js';
import { Logger } from '#app/logs/logger.js';
import { keywordsOf } from '#app/utils/knowledge/keywords.js';
import type { SearchHit } from '#app/interfaces/knowledge/knowledge.interfaces.js';
import type { AgentRow } from '#app/helpers/voice/views.js';
import type { AgentRespondDto } from '#app/dto/voice/agent-voice.dto.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import { VoiceAgentsRepository } from '#app/repositories/voice/voice-agents.repository.js';
import { buildAgentSystemPrompt, isHandoff, toSpokenText } from '#app/utils/voice/agent-prompt.js';
import { SentenceChunker } from '#app/utils/voice/sentence-chunker.js';
import { VoiceSpeechService, type Caller } from './voice-speech.service.js';
import type { CreditService } from '#app/services/billing/credit.service.js';

/** Spoken replies are short; the organization's maxOutputTokens applies below this cap. */
const MAX_REPLY_TOKENS = 400;

/**
 * The voice agent workflow, one turn:
 *
 *   user message → facts from the agent's knowledge bases
 *               → agent brain (LLM with the agent's persona, those facts and the org's AI defaults)
 *               → reply text → agent voice (ElevenLabs, via VoiceSpeechService) → audio
 *
 * Stateless: the caller sends earlier turns in `history`. The model is whatever LlmService serves
 * (Ollama qwen2.5:7b by default); speech goes through the agent's voice profile like any agent speech,
 * so usage is attributed to the agent.
 */
export class VoiceAgentBrainService {
  private readonly logger = new Logger('VoiceAgentBrain');

  constructor(
    private readonly agents: VoiceAgentsRepository,
    private readonly llm: LlmService,
    private readonly settings: SettingsService,
    private readonly speech: VoiceSpeechService,
    private readonly knowledge: KnowledgeService,
    /** Charges one credit per reply (absent in unit tests that do not meter credits) */
    private readonly credits?: Pick<CreditService, 'assertAvailable' | 'charge'>,
  ) {}

  private charge(caller: Caller, agentId: string, llm: { model: string; promptTokens?: number | null; completionTokens?: number | null }) {
    return this.credits?.charge({
      organizationId: caller.organizationId,
      userId: caller.userId,
      feature: 'ai_chat',
      metadata: { agentId, model: llm.model, promptTokens: llm.promptTokens ?? null, completionTokens: llm.completionTokens ?? null },
    });
  }

  /** Passages for this question, or undefined when no knowledge base is attached. */
  private async facts(organizationId: string, agent: AgentRow, dto: AgentRespondDto): Promise<SearchHit[] | undefined> {
    const use = (agent.knowledge ?? {}) as { faqs?: boolean; documents?: boolean; policies?: boolean };
    // The switches narrow what is used; with none of them set everything attached is used.
    const narrowed = !!(use.faqs || use.documents || use.policies);
    const sources = (await this.agents.answerSources(agent.id)).filter((s) => !narrowed || use.policies || s.type !== 'POLICY');
    if (!sources.length) return undefined;
    const excludeKinds = !narrowed ? [] : [
      ...(use.faqs ? [] : ['faq']),
      ...(use.documents || use.policies ? [] : ['document', 'website', 'audio-transcript', 'video-transcript']),
    ];
    // "And how much is it?" only makes sense with the question before it.
    const previous = (dto.history ?? []).filter((t) => t.role === 'user').at(-1)?.content ?? '';
    const query = keywordsOf(dto.message).length < 3 ? `${dto.message} ${previous}` : dto.message;
    try {
      return await this.knowledge.retrieveForAgent(organizationId, {
        baseIds: [...new Set(sources.map((s) => s.baseId!))], departmentId: agent.departmentId, query, excludeKinds,
      });
    } catch (e) {
      this.logger.error(`Knowledge search for agent ${agent.id} failed: ${(e as Error).message}`);
      return [];
    }
  }

  /** The model request for one turn: the agent persona, the org's AI defaults, history and the message. */
  private async prepare(caller: Caller, agentId: string, dto: AgentRespondDto, signal?: AbortSignal) {
    const { organizationId } = caller;
    const agent = await this.agents.findById(organizationId, agentId);
    if (!agent) throw voiceError(404, 'VOICE_AGENT_NOT_FOUND', 'Voice agent not found.');
    await this.credits?.assertAvailable(organizationId, 'ai_chat');
    const [org, ai, facts] = await Promise.all([
      this.agents.organizationName(organizationId),
      this.settings.getAi(organizationId),
      this.facts(organizationId, agent, dto),
    ]);
    const languages = (agent.languages ?? {}) as { primary?: string };
    const language = dto.language ?? languages.primary ?? ai.aiResponseLanguage;

    const system = buildAgentSystemPrompt({
      organizationName: org?.name ?? 'our company',
      agent: { name: agent.name, role: agent.role, description: agent.description, businessCategory: agent.businessCategory, personality: (agent.personality ?? {}) as Record<string, never> },
      language,
      ai: { tone: ai.aiTone, systemPrompt: ai.defaultSystemPrompt, guardrails: ai.promptGuardrails, handoffMessage: ai.handoffMessage },
      knowledge: facts,
    });
    const sources = [...new Map((facts ?? []).map((h) => [h.documentId, { documentId: h.documentId, title: h.title }])).values()];

    const request: ChatRequest = {
      messages: [{ role: 'system', content: system }, ...(dto.history ?? []).map((t) => ({ role: t.role, content: t.content })), { role: 'user', content: dto.message }],
      temperature: ai.aiTemperature,
      maxTokens: Math.min(ai.aiMaxOutputTokens, MAX_REPLY_TOKENS),
      signal,
    };
    return { request, language, handoffMessage: ai.handoffMessage, sources };
  }

  async respond(caller: Caller, agentId: string, dto: AgentRespondDto, signal?: AbortSignal) {
    const { request, language, handoffMessage, sources } = await this.prepare(caller, agentId, dto, signal);
    let llm;
    try {
      llm = await this.llm.chat(request);
    } catch (e) {
      if (e instanceof LlmError) throw voiceError(e.status, `LLM_${e.code}`, e.message);
      throw e;
    }
    const reply = toSpokenText(llm.text) || handoffMessage;
    await this.charge(caller, agentId, llm);

    const base = {
      agentId,
      message: dto.message,
      reply,
      language,
      handoff: isHandoff(reply, handoffMessage),
      /** Documents whose passages the agent was given for this answer */
      sources,
      llm: { provider: llm.provider, model: llm.model, latencyMs: llm.latencyMs, promptTokens: llm.promptTokens, completionTokens: llm.completionTokens, finishReason: llm.finishReason },
    };
    if (dto.speak === false) return { ...base, audio: null };

    // The reply is kept even when speech fails: the caller can still show it, or speak it another way.
    try {
      return { ...base, audio: await this.speech.generate(caller, { text: reply, agentId, language }, signal) };
    } catch (e) {
      if (!(e instanceof HttpException)) throw e;
      const body = e.getResponse() as { code?: string; message?: string };
      return { ...base, audio: null, audioError: { status: e.getStatus(), code: body.code ?? 'VOICE_ERROR', message: body.message ?? e.message } };
    }
  }

  /**
   * The same turn, streamed to cut latency: text deltas as the model writes, and each sentence spoken
   * as soon as it is complete (while the model writes the next), in order.
   *
   *   { type: 'text', delta }                                 as the model writes
   *   { type: 'audio', index, text, audioUrl, duration, … }    one per sentence, in order
   *   { type: 'audio_error', index, status, code, message }   speech failed; text keeps coming, no more audio
   *   { type: 'done', reply, handoff, llm, timings }          timings: firstTextMs, firstAudioMs, totalMs
   *   { type: 'error', status, code, message }                the model failed after the stream started
   *
   * Failures before the first event (unknown agent, model unreachable) throw, so they are ordinary
   * HTTP errors.
   */
  async respondStream(caller: Caller, agentId: string, dto: AgentRespondDto, emit: (event: BrainEvent) => Promise<void>, signal?: AbortSignal) {
    const started = Date.now();
    const { request, language, handoffMessage, sources } = await this.prepare(caller, agentId, dto, signal);
    const speak = dto.speak !== false;
    const chunker = new SentenceChunker();
    const timings = { firstTextMs: null as number | null, firstAudioMs: null as number | null, totalMs: 0 };

    // Speech: started as soon as a sentence is complete, at most SPEECH_CONCURRENCY at once,
    // emitted strictly in sentence order.
    let index = 0;
    let speechFailed = false;
    let emitted = Promise.resolve();
    const slots = new Semaphore(SPEECH_CONCURRENCY);
    const speakSentence = (sentence: string) => {
      const text = toSpokenText(sentence);
      if (!speak || !text) return;
      const i = index++;
      const audio = slots.run(() => (speechFailed ? Promise.resolve(null) : this.speech.generate(caller, { text, agentId, language }, signal))).then(
        (r) => ({ ok: true as const, r }),
        (e: unknown) => ({ ok: false as const, e }),
      );
      emitted = emitted.then(async () => {
        const out = await audio;
        if (speechFailed) return;
        if (out.ok) {
          if (!out.r) return;
          timings.firstAudioMs ??= Date.now() - started;
          await emit({ type: 'audio', index: i, text, ...out.r });
        } else {
          speechFailed = true; // e.g. the agent has no voice: say so once, keep the text coming
          const e = out.e;
          if (!(e instanceof HttpException)) throw e;
          const body = e.getResponse() as { code?: string; message?: string };
          await emit({ type: 'audio_error', index: i, status: e.getStatus(), code: body.code ?? 'VOICE_ERROR', message: body.message ?? e.message });
        }
      });
      // Handled here so a failure while the model is still streaming is not an unhandled rejection
      // (which would crash the process); it is rethrown where the chain is awaited.
      emitted.catch(() => undefined);
    };

    let llm: ChatReply;
    const stream = this.llm.chatStream(request);
    try {
      while (true) {
        const next = await stream.next();
        if (next.done) {
          llm = next.value;
          break;
        }
        timings.firstTextMs ??= Date.now() - started;
        await emit({ type: 'text', delta: next.value });
        for (const sentence of chunker.push(next.value)) speakSentence(sentence);
      }
    } catch (e) {
      if (!(e instanceof LlmError)) throw e;
      if (timings.firstTextMs === null) throw voiceError(e.status, `LLM_${e.code}`, e.message);
      await emitted.catch(() => undefined);
      await emit({ type: 'error', status: e.status, code: `LLM_${e.code}`, message: e.message });
      return;
    }
    const rest = chunker.flush();
    if (rest) speakSentence(rest);
    await emitted;

    const reply = toSpokenText(llm.text) || handoffMessage;
    await this.charge(caller, agentId, llm);
    timings.totalMs = Date.now() - started;
    await emit({
      type: 'done',
      agentId,
      reply,
      language,
      handoff: isHandoff(reply, handoffMessage),
      /** Documents whose passages the agent was given for this answer */
      sources,
      llm: { provider: llm.provider, model: llm.model, latencyMs: llm.latencyMs, promptTokens: llm.promptTokens, completionTokens: llm.completionTokens, finishReason: llm.finishReason },
      timings,
    });
  }

  /** Is the brain ready (model server reachable, model installed)? */
  status() {
    return this.llm.status();
  }
}

/** Speech requests one streamed reply may have in flight (ElevenLabs plans allow 2 to 15 concurrent). */
const SPEECH_CONCURRENCY = 3;

export type BrainEvent =
  | { type: 'text'; delta: string }
  | ({ type: 'audio'; index: number; text: string } & Awaited<ReturnType<VoiceSpeechService['generate']>>)
  | { type: 'audio_error'; index: number; status: number; code: string; message: string }
  | { type: 'error'; status: number; code: string; message: string }
  | { type: 'done'; agentId: string; reply: string; language: string; handoff: boolean; sources: { documentId: string; title: string }[]; llm: Record<string, unknown>; timings: { firstTextMs: number | null; firstAudioMs: number | null; totalMs: number } };

/** At most `limit` tasks at once; the rest wait their turn (FIFO). */
class Semaphore {
  private active = 0;
  private readonly waiting: (() => void)[] = [];
  constructor(private readonly limit: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) await new Promise<void>((resolve) => this.waiting.push(resolve));
    this.active++;
    try {
      return await task();
    } finally {
      this.active--;
      this.waiting.shift()?.();
    }
  }
}
