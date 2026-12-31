import { LlmError, providerBillingError, type ChatReply, type ChatRequest, type LlmProvider, type LlmStatus } from './llm-provider.interface.js';

// Retain partial tags across NDJSON records. Never pass hidden reasoning to TTS.
export function spokenDelta() {
  let pending = '';
  let depth = 0;
  return (part: string) => {
    pending += part;
    let output = '';
    while (pending) {
      const start = pending.indexOf('<');
      if (start < 0) {
        if (!depth) output += pending;
        pending = '';
        break;
      }
      if (!depth) output += pending.slice(0, start);
      pending = pending.slice(start);
      const end = pending.indexOf('>');
      if (end < 0) break;
      const tag = pending.slice(0, end + 1);
      if (/^<(think|thinking|reasoning|analysis)\b/i.test(tag)) depth++;
      else if (/^<\/(think|thinking|reasoning|analysis)\s*>/i.test(tag)) depth = Math.max(0, depth - 1);
      else if (!depth) output += tag;
      pending = pending.slice(end + 1);
    }
    return output;
  };
}

export interface OllamaConfig {
  baseUrl: string;
  model: string;
  timeoutMs: number;
  apiKey?: string;
  /** Ollama `keep_alive`: how long the model stays loaded after a request (loading it can take minutes). */
  keepAlive?: string;
  /** Injected in tests */
  fetch?: typeof fetch;
}

interface OllamaChatResponse {
  response?: string;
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
    const res = await this.generate(request, false);
    const data = (await res.json().catch(() => null)) as OllamaChatResponse | null;
    if (!res.ok) throw this.httpError(res.status, data?.error);
    const text = spokenDelta()(data?.message?.content ?? data?.response ?? '').trim();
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
    const res = await this.generate(request, true);
    if (!res.ok || !res.body) {
      const data = (await res.json().catch(() => null)) as OllamaChatResponse | null;
      throw this.httpError(res.status, data?.error);
    }
    const visible = spokenDelta();
    let text = '';
    let last: OllamaChatResponse | null = null;
    try {
      for await (const line of ndjsonLines(res.body)) {
        const chunk = JSON.parse(line) as OllamaChatResponse;
        if (chunk.error) throw new LlmError('UPSTREAM', 'Ollama stream failed.', 502);
        const delta = visible(chunk.message?.content ?? chunk.response ?? '');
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

  private generate(request: ChatRequest, stream: boolean) {
    const body = this.body(request, stream);
    // On the small R1 build /chat can consume the entire voice budget before
    // producing any visible tokens. Use its native template in direct-answer mode.
    if (request.voice && process.env.NODE_ENV === 'development' && process.env.VOICE_DEV_MODELS === 'true' &&
        this.model === 'deepseek-r1:1.5b' && this.baseUrl === 'http://127.0.0.1:11434') {
      const { messages, ...settings } = body;
      const prompt = messages.map(({ role, content }) => {
        const text = content.replaceAll('\uFF5C', '|');
        if (role === 'system') return text;
        return role === 'user' ? '<\uFF5CUser\uFF5C>' + text
          : '<\uFF5CAssistant\uFF5C>' + text + '<\uFF5Cend\u2581of\u2581sentence\uFF5C>';
      }).join('') + '<\uFF5CAssistant\uFF5C><think>\n\n</think>\n\n';
      return this.request('/api/generate', { method: 'POST', signal: request.signal,
        body: JSON.stringify({ ...settings, raw: true, prompt, format: request.responseSchema }) });
    }
    return this.request('/api/chat', { method: 'POST', body: JSON.stringify(body), signal: request.signal });
  }

  private body(request: ChatRequest, stream: boolean) {
    return {
      model: this.model,
      messages: request.messages,
      ...(this.baseUrl === 'https://ollama.com' || request.voice ? { think: false } : {}),
      stream,
      ...(this.config.keepAlive ? { keep_alive: this.config.keepAlive } : {}),
      options: {
        ...(request.voice && process.env.NODE_ENV === 'development' && process.env.VOICE_DEV_MODELS === 'true' ? { num_thread: 2 } : {}),
        ...(request.voice ? { num_ctx: request.voice.config.context } : {}),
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
      return await this.fetch(`${this.baseUrl}${path}`, {
        method: init.method,
        body: init.body,
        signal,
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...(this.config.apiKey ? { authorization: `Bearer ${this.config.apiKey}` } : {}),
        },
      });
    } catch (e) {
      if (init.signal?.aborted) throw new LlmError('CANCELLED', 'The request was cancelled.', 499);
      if (timeout.aborted) throw new LlmError('TIMEOUT', `The language model did not answer within ${Math.round(timeoutMs / 1000)} s.`, 504);
      throw new LlmError('UNREACHABLE', `Cannot reach Ollama. Check the inference server.`, 503);
    }
  }

  private httpError(status: number, _detail?: string): LlmError {
    if (status === 402) return providerBillingError();
    if (this.baseUrl === 'https://ollama.com') return new LlmError('UPSTREAM', 'Ollama Cloud HTTP ' + status, status);
    if (status === 404) return new LlmError('MODEL_NOT_FOUND', `The model ${this.model} is not installed in Ollama: run \`ollama pull ${this.model}\`.`, 503);
    return new LlmError('UPSTREAM', `Ollama answered ${status}.`, 502);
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
