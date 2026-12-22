import { LlmError, type ChatReply, type ChatRequest, type LlmProvider, type LlmStatus } from './llm-provider.interface.js';

export interface OllamaConfig {
  baseUrl: string;
  model: string;
  timeoutMs: number;
  /** Ollama `keep_alive`: how long the model stays loaded after a request (loading it can take minutes). */
  keepAlive?: string;
  /** Injected in tests */
  fetch?: typeof fetch;
}

interface OllamaChatResponse {
  message?: { role?: string; content?: string };
  done?: boolean;
  done_reason?: string;
  prompt_eval_count?: number;
  eval_count?: number;
  error?: string;
}

/**
 * Local models through Ollama's REST API (`POST /api/chat`, `GET /api/tags`). The default model is
 * qwen2.5:7b, installed with `ollama pull qwen2.5:7b`.
 */
export class OllamaProvider implements LlmProvider {
  readonly key = 'ollama' as const;
  readonly model: string;
  private readonly baseUrl: string;
  private readonly fetch: typeof fetch;

  constructor(private readonly config: OllamaConfig) {
    this.model = config.model;
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.fetch = config.fetch ?? ((...args) => fetch(...args));
  }

  async chat(request: ChatRequest): Promise<ChatReply> {
    const started = Date.now();
    const res = await this.request('/api/chat', { method: 'POST', body: JSON.stringify(this.body(request, false)), signal: request.signal });
    const data = (await res.json().catch(() => null)) as OllamaChatResponse | null;
    if (!res.ok) throw this.httpError(res.status, data?.error);
    const text = data?.message?.content?.trim();
    if (!text) throw new LlmError('BAD_RESPONSE', 'The language model returned an empty reply.', 502);
    return {
      text,
      provider: this.key,
      model: this.model,
      latencyMs: Date.now() - started,
      promptTokens: data?.prompt_eval_count ?? null,
      completionTokens: data?.eval_count ?? null,
      finishReason: data?.done_reason ?? null,
    };
  }

  async *chatStream(request: ChatRequest): AsyncGenerator<string, ChatReply, void> {
    const started = Date.now();
    const res = await this.request('/api/chat', { method: 'POST', body: JSON.stringify(this.body(request, true)), signal: request.signal });
    if (!res.ok || !res.body) {
      const data = (await res.json().catch(() => null)) as OllamaChatResponse | null;
      throw this.httpError(res.status, data?.error);
    }
    let text = '';
    let last: OllamaChatResponse | null = null;
    try {
      for await (const line of ndjsonLines(res.body)) {
        const chunk = JSON.parse(line) as OllamaChatResponse;
        if (chunk.error) throw new LlmError('UPSTREAM', 'Ollama stream failed.', 502);
        const delta = chunk.message?.content ?? '';
        if (delta) {
          text += delta;
          yield delta;
        }
        if (chunk.done) last = chunk;
      }
    } catch (e) {
      if (e instanceof LlmError) throw e;
      if (request.signal?.aborted) throw new LlmError('CANCELLED', 'The request was cancelled.', 499);
      if (e instanceof SyntaxError) throw new LlmError('BAD_RESPONSE', 'Ollama sent an unreadable stream.', 502);
      throw new LlmError('TIMEOUT', `The language model stopped answering (${(e as Error).message}).`, 504);
    }
    if (!last && this.baseUrl === 'https://ollama.com') throw new LlmError('BAD_RESPONSE', 'Incomplete cloud stream.', 502);
    if (!text.trim()) throw new LlmError('BAD_RESPONSE', 'The language model returned an empty reply.', 502);
    return {
      text: text.trim(),
      provider: this.key,
      model: this.model,
      latencyMs: Date.now() - started,
      promptTokens: last?.prompt_eval_count ?? null,
      completionTokens: last?.eval_count ?? null,
      finishReason: last?.done_reason ?? null,
    };
  }

  private body(request: ChatRequest, stream: boolean) {
    return {
      model: this.model,
      messages: request.messages,
      ...(this.baseUrl === 'https://ollama.com' ? { think: false } : {}),
      stream,
      ...(this.config.keepAlive ? { keep_alive: this.config.keepAlive } : {}),
      options: {
        ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
        ...(request.maxTokens !== undefined ? { num_predict: request.maxTokens } : {}),
      },
    };
  }

  async status(): Promise<LlmStatus> {
    const started = Date.now();
    try {
      const res = await this.request('/api/tags', { method: 'GET' }, Math.min(this.config.timeoutMs, 5000));
      if (!res.ok) throw this.httpError(res.status);
      const data = (await res.json()) as { models?: { name?: string; model?: string }[] };
      const latencyMs = Date.now() - started;
      const installed = (data.models ?? []).some((m) => sameModel(m.name ?? m.model ?? '', this.model));
      return installed
        ? { provider: this.key, model: this.model, status: 'ready', message: `Ollama is serving ${this.model}.`, latencyMs }
        : { provider: this.key, model: this.model, status: 'model_missing', message: `Ollama is running but ${this.model} is not installed: run \`ollama pull ${this.model}\`.`, latencyMs };
    } catch (e) {
      const err = e instanceof LlmError ? e : new LlmError('UPSTREAM', (e as Error).message, 502);
      return { provider: this.key, model: this.model, status: 'unreachable', message: err.message, latencyMs: null };
    }
  }

  /** fetch with a timeout and the caller's cancellation; network failures become LlmErrors. */
  private async request(path: string, init: { method: string; body?: string; signal?: AbortSignal }, timeoutMs = this.config.timeoutMs): Promise<Response> {
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
    try {
      return await this.fetch(`${this.baseUrl}${path}`, { method: init.method, body: init.body, signal, headers: { 'content-type': 'application/json', accept: 'application/json' } });
    } catch (e) {
      if (init.signal?.aborted) throw new LlmError('CANCELLED', 'The request was cancelled.', 499);
      if (timeout.aborted) throw new LlmError('TIMEOUT', `The language model did not answer within ${Math.round(timeoutMs / 1000)} s.`, 504);
      throw new LlmError('UNREACHABLE', `Cannot reach Ollama at ${this.baseUrl}: is it running? (${(e as Error).message})`, 503);
    }
  }

  private httpError(status: number, detail?: string): LlmError {
    if (this.baseUrl === 'https://ollama.com') return new LlmError('UPSTREAM', 'Ollama Cloud HTTP ' + status, status);
    if (status === 404) return new LlmError('MODEL_NOT_FOUND', `The model ${this.model} is not installed in Ollama: run \`ollama pull ${this.model}\`.`, 503);
    return new LlmError('UPSTREAM', `Ollama answered ${status}${detail ? `: ${detail}` : ''}.`, 502);
  }
}

/** Lines of a newline-delimited JSON body, as they arrive. */
async function* ndjsonLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) yield line;
    }
  }
  if (buffer.trim()) yield buffer.trim();
}

/** "qwen2.5:7b" matches "qwen2.5:7b"; an untagged name matches ":latest". */
function sameModel(installed: string, wanted: string) {
  const norm = (m: string) => (m.includes(':') ? m : `${m}:latest`);
  return norm(installed) === norm(wanted);
}
