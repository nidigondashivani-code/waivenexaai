import type { AppConfigService } from '#app/config/app-config.service.js';
import { LlmError, type ChatRequest } from './llm-provider.interface.js';
import { OllamaProvider } from './ollama.provider.js';

const origin = 'https://ollama.com';

/** Support-only Cloud client. The bearer credential stays in the transport closure. */
export class OllamaService {
  private readonly client?: OllamaProvider;
  private verifiedUntil = 0;
  private retryAfter = 0;

  constructor(config: AppConfigService, transport: typeof fetch = fetch) {
    const key = config.get('OLLAMA_API_KEY')?.trim();
    const baseUrl = config.get('OLLAMA_BASE_URL').replace(/\/+$/, '');
    if (config.get('LLM_PROVIDER') !== 'ollama' || !key || baseUrl !== origin) return;
    this.client = new OllamaProvider({
      model: config.get('OLLAMA_MODEL'), baseUrl,
      timeoutMs: Math.min(config.get('LLM_TIMEOUT_MS'), 35000),
      fetch: async (url, init) => {
        if (url !== origin + '/api/chat' && url !== origin + '/api/tags') throw Error('Invalid endpoint');
        const headers = new Headers(init?.headers);
        headers.set('Authorization', 'Bearer ' + key);
        const response = await transport(url, { ...init, headers, redirect: 'error' });
        if (!response.ok) {
          this.verifiedUntil = 0;
          this.retryAfter = Date.now() + ([401,402,403,429].includes(response.status) ? 60000 : 15000);
          await response.body?.cancel().catch(() => undefined);
          // Never forward upstream diagnostics, which may contain account details.
          return new Response(null, { status: response.status });
        }
        return response;
      },
    });
  }

  get coolingDown() {
    return Date.now() < this.retryAfter;
  }

  get available() {
    return this.verifiedUntil > Date.now() && this.retryAfter <= Date.now();
  }

  async listed() {
    if (!this.client || this.retryAfter > Date.now()) return false;
    return (await this.client.status()).status === 'ready';
  }

  async *chatStream(request: ChatRequest) {
    if (!this.client || this.retryAfter > Date.now()) throw new LlmError('DISABLED', 'Cloud unavailable.', 503);
    try {
      const result = yield* this.client.chatStream(request);
      this.verifiedUntil = Date.now() + 300000;
      return result;
    } catch (error) {
      if (!request.signal?.aborted) this.verifiedUntil = 0;
      if (error instanceof LlmError) throw error;
      throw new LlmError('UPSTREAM', 'Cloud request failed.', 502);
    }
  }
}
