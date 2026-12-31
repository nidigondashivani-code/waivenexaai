import type { PrismaService } from '#app/prisma/prisma.service.js';
import { development, lightweight, VoiceModels } from './voice-models.js';
import { Logger } from '#app/logs/logger.js';
import { AppConfigService } from '#app/config/app-config.service.js';
import { LlmError, type ChatReply, type ChatRequest, type LlmProvider, type LlmStatus } from './llm-provider.interface.js';
import { OllamaProvider } from './ollama.provider.js';
import { OpenAiProvider } from './openai.provider.js';

/** Provider key → factory. Add a model backend here (and to LLM_PROVIDER in env.validation.ts). */
const LLM_PROVIDER_FACTORIES: Record<string, (config: AppConfigService) => LlmProvider> = {
  ollama: (c) => {
    const baseUrl = c.get('OLLAMA_BASE_URL');
    const apiKey = c.get('OLLAMA_API_KEY')?.trim() || undefined;
    const isCloud = new URL(baseUrl).hostname === 'ollama.com';
    // Only fall back to local Ollama when pointing at ollama.com without an API key configured.
    return new OllamaProvider({
      ...(isCloud && !apiKey
        ? { baseUrl: 'http://localhost:11434', model: 'qwen2.5:7b' }
        : { baseUrl, model: c.get('OLLAMA_MODEL'), apiKey }),
      timeoutMs: c.get('LLM_TIMEOUT_MS'),
      keepAlive: c.get('OLLAMA_KEEP_ALIVE'),
    });
  },
  openai: (c) =>
    new OpenAiProvider({
      apiKey: c.get('OPENAI_API_KEY')?.trim() ?? '',
      baseUrl: c.get('OPENAI_BASE_URL'),
      model: c.get('OPENAI_MODEL'),
      timeoutMs: c.get('LLM_TIMEOUT_MS'),
    }),
};

/**
 * The platform's language model, chosen by LLM_PROVIDER. Callers never see the provider: they send
 * chat messages and get a reply, or an LlmError. Logs model, latency and token counts, never content.
 */
export class LlmService {
  private readonly logger = new Logger('Llm');
  private readonly provider: LlmProvider | null;

  readonly models: VoiceModels;
  private readonly origin: string;
  private readonly providerKey: 'ollama' | 'openai' | 'none';
  private selected = (model: string): LlmProvider =>
    this.providerKey === 'openai'
      ? new OpenAiProvider({
          apiKey: this.config.get('OPENAI_API_KEY')?.trim() ?? '',
          baseUrl: this.config.get('OPENAI_BASE_URL'),
          model: this.config.get('OPENAI_MODEL'),
          timeoutMs: this.config.get('LLM_TIMEOUT_MS'),
        })
      : new OllamaProvider({
          baseUrl: this.origin,
          model,
          timeoutMs: this.config.get('LLM_TIMEOUT_MS'),
          keepAlive: this.config.get('OLLAMA_KEEP_ALIVE'),
        });

  constructor(private readonly config: AppConfigService, db: PrismaService) {
    const key = config.get('LLM_PROVIDER');
    this.providerKey = key;
    const base = new URL(config.get('OLLAMA_BASE_URL'));
    this.origin = development ? 'http://127.0.0.1:11434' : base.hostname === 'ollama.com' ? 'http://localhost:11434' : base.origin;
    this.models = new VoiceModels(db, this.origin, key !== 'none');
    this.provider = key === 'none' ? null : (development && key === 'ollama') ? this.selected(lightweight[0]) : (LLM_PROVIDER_FACTORIES[key]?.(config) ?? null);
  }

  get enabled() {
    return !!this.provider;
  }

  async chat(request: ChatRequest): Promise<ChatReply> {
    if (!this.provider) throw new LlmError('DISABLED', 'AI replies are turned off on this server (LLM_PROVIDER=none).', 503);
    try {
      if (request.voice && this.providerKey !== 'openai') {
        const result = await this.models.run(request, request.voice, this.selected, false).next();
        if (!result.done) throw new LlmError('BAD_RESPONSE', 'Unexpected stream.', 502);
        return result.value;
      }
      const reply = await this.provider.chat(request);
      this.logger.log(`chat ${reply.provider}/${reply.model} ${reply.latencyMs}ms tokens=${reply.promptTokens ?? '?'}+${reply.completionTokens ?? '?'} finish=${reply.finishReason ?? '?'}`);
      return reply;
    } catch (e) {
      const err = e instanceof LlmError ? e : new LlmError('UPSTREAM', (e as Error).message, 502);
      if (err.code !== 'CANCELLED') this.logger.warn(`chat ${this.provider.key}/${this.provider.model} failed: ${err.code} ${err.message}`);
      throw err;
    }
  }

  /** Streams a reply (text deltas), then returns it with its stats. Same errors as chat(). */
  async *chatStream(request: ChatRequest): AsyncGenerator<string, ChatReply, void> {
    if (!this.provider) throw new LlmError('DISABLED', 'AI replies are turned off on this server (LLM_PROVIDER=none).', 503);
    const started = Date.now();
    let firstMs: number | null = null;
    try {
      if (request.voice && this.providerKey !== 'openai') return yield* this.models.run(request, request.voice, this.selected, true);
      const stream = this.provider.chatStream(request);
      while (true) {
        const next = await stream.next();
        if (next.done) {
          const reply = next.value;
          this.logger.log(`stream ${reply.provider}/${reply.model} first=${firstMs ?? '?'}ms total=${reply.latencyMs}ms tokens=${reply.promptTokens ?? '?'}+${reply.completionTokens ?? '?'} finish=${reply.finishReason ?? '?'}`);
          return reply;
        }
        firstMs ??= Date.now() - started;
        yield next.value;
      }
    } catch (e) {
      const err = e instanceof LlmError ? e : new LlmError('UPSTREAM', (e as Error).message, 502);
      if (err.code !== 'CANCELLED') this.logger.warn(`stream ${this.provider.key}/${this.provider.model} failed: ${err.code} ${err.message}`);
      throw err;
    }
  }

  status(): Promise<LlmStatus> {
    if (!this.provider) return Promise.resolve({ provider: 'none', model: null, status: 'disabled', message: 'AI replies are turned off (LLM_PROVIDER=none).', latencyMs: null });
    return this.provider.status();
  }
}
