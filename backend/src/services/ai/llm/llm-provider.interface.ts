/**
 * The LlmProvider interface: the only way the platform calls a language model.
 *
 *   AI agent (voice, WhatsApp, email …) → LlmService → LlmProvider → model server
 *
 * Adding a model backend (Claude, OpenAI, vLLM …) means implementing this interface and adding a
 * factory to LLM_PROVIDER_FACTORIES in llm.service.ts. Nothing that uses LlmService changes.
 */

export type LlmProviderKey = 'ollama' | 'openai';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  voice?: import('./voice-models.js').VoiceScope;
  messages: ChatMessage[];
  responseSchema?: Record<string, unknown>;
  /** 0 … 1 */
  temperature?: number;
  /** Upper bound on generated tokens */
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface ChatReply {
  text: string;
  provider: LlmProviderKey;
  model: string;
  /** Request start to complete reply */
  latencyMs: number;
  promptTokens: number | null;
  completionTokens: number | null;
  /** Why generation stopped: "stop" (complete) or "length" (hit maxTokens) */
  finishReason: string | null;
}

export interface LlmStatus {
  provider: LlmProviderKey | 'none';
  model: string | null;
  status: 'ready' | 'model_missing' | 'unreachable' | 'disabled';
  message: string;
  latencyMs: number | null;
}

export type LlmErrorCode = 'DISABLED' | 'UNREACHABLE' | 'MODEL_NOT_FOUND' | 'TIMEOUT' | 'CANCELLED' | 'BAD_RESPONSE' | 'UPSTREAM' | 'PROVIDER_BILLING';

export function providerBillingError() {
  return new LlmError('PROVIDER_BILLING', 'The AI provider declined this request. Ask your administrator to check the model and provider credits. Your message can be retried.', 503);
}

/** A model failure in platform terms; `status` is the HTTP status the API answers with. */
export class LlmError extends Error {
  constructor(
    readonly code: LlmErrorCode,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'LlmError';
  }
}

export interface LlmProvider {
  readonly key: LlmProviderKey;
  readonly model: string;
  /** One complete reply (no streaming). Throws LlmError. */
  chat(request: ChatRequest): Promise<ChatReply>;
  /**
   * The reply as it is generated: yields text deltas, returns the complete reply with its stats.
   * Failures before the first delta and mid-stream both throw LlmError.
   */
  chatStream(request: ChatRequest): AsyncGenerator<string, ChatReply, void>;
  /** Is the server reachable and the model installed? Never throws. */
  status(): Promise<LlmStatus>;
}
