/**
 * In-memory stand-in for Ollama's REST API (`POST /api/chat`, `GET /api/tags`), for tests. Records
 * every request; `mode` switches between a healthy server, a missing model and a server that is down.
 */
export const OLLAMA_ORIGIN = 'http://localhost:11434';

interface ChatCall {
  model: string;
  messages: { role: string; content: string }[];
  options: Record<string, unknown>;
}

export class FakeOllama {
  calls: ChatCall[] = [];
  mode: 'ok' | 'model_missing' | 'down' | 'break_mid_stream' = 'ok';
  /** Delay before each streamed token (ms) */
  tokenDelayMs = 0;
  /** Next reply text */
  reply = 'Sure, I can help with that.';
  models = ['qwen2.5:7b'];

  reset() {
    this.calls = [];
    this.mode = 'ok';
    this.reply = 'Sure, I can help with that.';
    this.tokenDelayMs = 0;
  }

  handles(url: string) {
    return url.startsWith(OLLAMA_ORIGIN);
  }

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (this.mode === 'down') throw new TypeError('fetch failed');
    if (url.pathname === '/api/tags') {
      const models = this.mode === 'model_missing' ? [] : this.models;
      return Response.json({ models: models.map((name) => ({ name, model: name })) });
    }
    if (url.pathname === '/api/chat' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as ChatCall & { stream: boolean; keep_alive?: string };
      this.calls.push({ model: body.model, messages: body.messages, options: body.options });
      if (this.mode === 'model_missing' || !this.models.includes(body.model)) {
        return Response.json({ error: `model "${body.model}" not found, try pulling it first` }, { status: 404 });
      }
      if (body.stream) return new Response(this.ndjson(body.model, init.signal), { headers: { 'content-type': 'application/x-ndjson' } });
      return Response.json({
        model: body.model,
        message: { role: 'assistant', content: this.reply },
        done: true,
        done_reason: 'stop',
        prompt_eval_count: 120,
        eval_count: 18,
      });
    }
    return Response.json({ error: 'not found' }, { status: 404 });
  };

  /** The reply as Ollama streams it: one JSON line per token (here: per word), then a done line. */
  private ndjson(model: string, signal?: AbortSignal | null): ReadableStream<Uint8Array> {
    const tokens = this.reply.match(/\S+\s*/g) ?? [];
    const enc = new TextEncoder();
    const line = (o: object) => enc.encode(`${JSON.stringify(o)}\n`);
    const { tokenDelayMs, mode } = this;
    let i = 0;
    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (signal?.aborted) return controller.error(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        if (tokenDelayMs) await new Promise((r) => setTimeout(r, tokenDelayMs));
        if (mode === 'break_mid_stream' && i === 2) {
          controller.enqueue(line({ error: 'model runner crashed' }));
          return controller.close();
        }
        if (i < tokens.length) return controller.enqueue(line({ model, message: { role: 'assistant', content: tokens[i++] }, done: false }));
        controller.enqueue(line({ model, message: { role: 'assistant', content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 120, eval_count: tokens.length }));
        controller.close();
      },
    });
  }
}
