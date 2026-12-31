import { LlmError, providerBillingError, type ChatReply, type ChatRequest, type LlmProvider, type LlmStatus } from './llm-provider.interface.js';

export interface OpenAiConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  fetch?: typeof fetch;
}

interface OpenAiChatResponse {
  choices?: Array<{
    message?: { role?: string; content?: string };
    delta?: { content?: string };
    finish_reason?: string | null;
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
  };
  error?: { message?: string; code?: string };
}

/**
 * OpenAI Chat Completions provider (`POST /chat/completions`).
 */
export class OpenAiProvider implements LlmProvider {
  readonly key = 'openai' as const;
  readonly model: string;
  private readonly baseUrl: string;
  private readonly fetch: typeof fetch;

  constructor(private readonly config: OpenAiConfig) {
    this.model = config.model;
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.fetch = config.fetch ?? ((...args) => fetch(...args));
  }

  async chat(request: ChatRequest): Promise<ChatReply> {
    const started = Date.now();
    const res = await this.completion(request, false);
    const data = (await res.json().catch(() => null)) as OpenAiChatResponse | null;
    if (!res.ok) throw this.httpError(res.status, data?.error?.message);
    const choice = data?.choices?.[0];
    const text = choice?.message?.content?.trim();
    if (!text) throw new LlmError('BAD_RESPONSE', 'The language model returned an empty reply.', 502);
    return {
      text,
      provider: this.key,
      model: this.model,
      latencyMs: Date.now() - started,
      promptTokens: data?.usage?.prompt_tokens ?? null,
      completionTokens: data?.usage?.completion_tokens ?? null,
      finishReason: choice?.finish_reason ?? null,
    };
  }

  async *chatStream(request: ChatRequest): AsyncGenerator<string, ChatReply, void> {
    const started = Date.now();
    const res = await this.completion(request, true);
    if (!res.ok || !res.body) {
      const data = (await res.json().catch(() => null)) as OpenAiChatResponse | null;
      throw this.httpError(res.status, data?.error?.message);
    }

    let text = '';
    let finishReason: string | null = null;
    let promptTokens: number | null = null;
    let completionTokens: number | null = null;

    try {
      for await (const dataLine of sseDataLines(res.body)) {
        if (dataLine === '[DONE]') break;
        const chunk = JSON.parse(dataLine) as OpenAiChatResponse;
        if (chunk.error?.message) throw new LlmError('UPSTREAM', chunk.error.message, 502);
        const choice = chunk.choices?.[0];
        const delta = choice?.delta?.content ?? '';
        if (delta) {
          text += delta;
          yield delta;
        }
        if (choice?.finish_reason) finishReason = choice.finish_reason;
        if (chunk.usage) {
          promptTokens = chunk.usage.prompt_tokens ?? promptTokens;
          completionTokens = chunk.usage.completion_tokens ?? completionTokens;
        }
      }
    } catch (e) {
      if (e instanceof LlmError) throw e;
      if (request.signal?.aborted) throw new LlmError('CANCELLED', 'The request was cancelled.', 499);
      if (e instanceof SyntaxError) throw new LlmError('BAD_RESPONSE', 'OpenAI sent an unreadable stream.', 502);
      throw new LlmError('TIMEOUT', `The language model stopped answering (${(e as Error).message}).`, 504);
    }

    if (!text.trim()) throw new LlmError('BAD_RESPONSE', 'The language model returned an empty reply.', 502);
    return {
      text: text.trim(),
      provider: this.key,
      model: this.model,
      latencyMs: Date.now() - started,
      promptTokens,
      completionTokens,
      finishReason,
    };
  }

  async status(): Promise<LlmStatus> {
    if (!this.config.apiKey.trim()) {
      return { provider: this.key, model: this.model, status: 'disabled', message: 'OPENAI_API_KEY is not configured.', latencyMs: null };
    }
    const started = Date.now();
    try {
      const res = await this.request('/models', { method: 'GET' }, Math.min(this.config.timeoutMs, 5000));
      if (!res.ok) throw this.httpError(res.status);
      return {
        provider: this.key,
        model: this.model,
        status: 'ready',
        message: `OpenAI is serving ${this.model}.`,
        latencyMs: Date.now() - started,
      };
    } catch (e) {
      const err = e instanceof LlmError ? e : new LlmError('UPSTREAM', (e as Error).message, 502);
      return { provider: this.key, model: this.model, status: 'unreachable', message: err.message, latencyMs: null };
    }
  }

  private body(request: ChatRequest, stream: boolean) {
    return {
      model: this.model,
      messages: request.messages,
      stream,
      ...(stream ? { stream_options: { include_usage: true } } : {}),
      ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
      ...(request.maxTokens !== undefined ? { max_tokens: request.maxTokens } : {}),
      ...(request.responseSchema ? { response_format: { type: 'json_object' } } : {}),
    };
  }

  private async completion(request: ChatRequest, stream: boolean): Promise<Response> {
    const send = (input: ChatRequest) => this.request('/chat/completions', {
      method: 'POST', body: JSON.stringify(this.body(input, stream)), signal: input.signal,
    });
    const res = await send(request);
    if (res.status !== 402) return res;
    // Retry only a rejected request with an explicit smaller output budget.
    // Never replay a partial stream or switch providers implicitly.
    const data = await res.json().catch(() => null) as OpenAiChatResponse | null;
    const limit = Number(/can only afford\s+([\d,]+)\b/i.exec(data?.error?.message ?? '')?.[1]?.replaceAll(',', ''));
    if (request.signal?.aborted) throw new LlmError('CANCELLED', 'The request was cancelled.', 499);
    if (!request.responseSchema && request.maxTokens && Number.isSafeInteger(limit) && limit >= 32 && limit < request.maxTokens) {
      return send({ ...request, maxTokens: limit });
    }
    throw providerBillingError();
  }

  private async request(path: string, init: { method: string; body?: string; signal?: AbortSignal }, timeoutMs = this.config.timeoutMs): Promise<Response> {
    const key = this.config.apiKey.trim();
    if (!key) throw new LlmError('DISABLED', 'OPENAI_API_KEY is not configured on this server.', 503);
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
          authorization: `Bearer ${key}`,
        },
      });
    } catch (e) {
      if (init.signal?.aborted) throw new LlmError('CANCELLED', 'The request was cancelled.', 499);
      if (timeout.aborted) throw new LlmError('TIMEOUT', `The language model did not answer within ${Math.round(timeoutMs / 1000)} s.`, 504);
      throw new LlmError('UNREACHABLE', 'Cannot reach OpenAI API.', 503);
    }
  }

  private httpError(status: number, detail?: string): LlmError {
    if (status === 402) return providerBillingError();
    if (status === 404) return new LlmError('MODEL_NOT_FOUND', detail ?? `OpenAI model ${this.model} was not found.`, 502);
    return new LlmError('UPSTREAM', detail ? `OpenAI: ${detail}` : `OpenAI HTTP ${status}`, status >= 400 && status < 600 ? status : 502);
  }
}

async function* sseDataLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line.startsWith('data:')) {
        yield line.slice(5).trim();
      }
    }
  }
  const rest = buffer.trim();
  if (rest.startsWith('data:')) yield rest.slice(5).trim();
}
