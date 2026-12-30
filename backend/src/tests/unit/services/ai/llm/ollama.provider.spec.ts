import { describe, expect, it, jest } from '@jest/globals';
import { LlmError } from '#app/services/ai/llm/llm-provider.interface.js';
import { OllamaProvider, spokenDelta } from '#app/services/ai/llm/ollama.provider.js';

const json = (body: unknown, status = 200) => Promise.resolve(Response.json(body, { status }));
const provider = (fetch: (url: string, init?: RequestInit) => Promise<Response>, timeoutMs = 1000, keepAlive?: string) =>
  new OllamaProvider({ baseUrl: 'http://ollama:11434/', model: 'qwen2.5:7b', timeoutMs, keepAlive, fetch: fetch as unknown as typeof globalThis.fetch });

describe('OllamaProvider', () => {
  it('suppresses reasoning across split tags, nested blocks and unfinished streams', () => {
    const filter = spokenDelta();
    expect(['<thi','nk>hidden<analysis>still hidden</analysis></th','ink>Hello', ' there<reasoning>private'].map(filter).join('')).toBe('Hello there');
  });

  it('uses only visible content for a completed response', async () => {
    const reply = await provider(() => json({ message: { content: '<think>private</think>Welcome', thinking: 'private' } })).chat({ messages: [] });
    expect(reply.text).toBe('Welcome');
  });
  it('sends a non-streaming chat with options and maps the reply', async () => {
    const fetch = jest.fn((_url: string, _init?: RequestInit) =>
      json({ message: { role: 'assistant', content: '  Hello there.  ' }, done: true, done_reason: 'stop', prompt_eval_count: 12, eval_count: 4 }));
    const reply = await provider(fetch, 1000, '30m').chat({ messages: [{ role: 'user', content: 'Hi' }], temperature: 0.2, maxTokens: 50 });
    expect(reply).toMatchObject({ text: 'Hello there.', provider: 'ollama', model: 'qwen2.5:7b', promptTokens: 12, completionTokens: 4, finishReason: 'stop' });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('http://ollama:11434/api/chat');
    expect(JSON.parse(String(init!.body))).toEqual({ model: 'qwen2.5:7b', messages: [{ role: 'user', content: 'Hi' }], stream: false, keep_alive: '30m', options: { temperature: 0.2, num_predict: 50 } });
  });

  it('turns failures into LlmErrors with useful messages', async () => {
    const expectError = async (p: Promise<unknown>, code: string, status: number) => {
      const e = await p.then(() => null, (x: unknown) => x);
      expect(e).toBeInstanceOf(LlmError);
      expect(e).toMatchObject({ code, status });
      return e as LlmError;
    };
    const missing = await expectError(provider(() => json({ error: 'model not found' }, 404)).chat({ messages: [] }), 'MODEL_NOT_FOUND', 503);
    expect(missing.message).toContain('ollama pull qwen2.5:7b');
    await expectError(provider(() => Promise.reject(new TypeError('fetch failed'))).chat({ messages: [] }), 'UNREACHABLE', 503);
    await expectError(provider(() => json({ error: 'boom' }, 500)).chat({ messages: [] }), 'UPSTREAM', 502);
    await expectError(provider(() => json({ message: { content: '   ' } })).chat({ messages: [] }), 'BAD_RESPONSE', 502);

    const hang = (_url: string, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init!.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    await expectError(provider(hang, 20).chat({ messages: [] }), 'TIMEOUT', 504);
    const cancel = new AbortController();
    const pending = provider(hang).chat({ messages: [], signal: cancel.signal });
    cancel.abort();
    await expectError(pending, 'CANCELLED', 499);
  });

  it('reports whether the model is installed', async () => {
    expect(await provider(() => json({ models: [{ name: 'qwen2.5:7b' }] })).status()).toMatchObject({ status: 'ready', model: 'qwen2.5:7b' });
    expect(await provider(() => json({ models: [{ name: 'llama3:latest' }] })).status()).toMatchObject({ status: 'model_missing', message: expect.stringContaining('ollama pull qwen2.5:7b') });
    expect(await provider(() => Promise.reject(new TypeError('fetch failed'))).status()).toMatchObject({ status: 'unreachable', latencyMs: null });
  });
});

describe('OllamaProvider streaming', () => {
  const ndjson = (lines: object[], splitEvery = 7) => {
    const text = lines.map((l) => `${JSON.stringify(l)}\n`).join('');
    const parts = text.match(new RegExp(`[\\s\\S]{1,${splitEvery}}`, 'g'))!; // lines split across network chunks
    return new Response(new ReadableStream({ start(c) { for (const p of parts) c.enqueue(new TextEncoder().encode(p)); c.close(); } }));
  };

  it('yields deltas as they arrive and returns the full reply with stats', async () => {
    const fetch = jest.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(ndjson([{ message: { content: 'Hel' } }, { message: { content: 'lo there.' } }, { message: { content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 9, eval_count: 3 }])));
    const stream = provider(fetch).chatStream({ messages: [{ role: 'user', content: 'Hi' }] });
    const deltas: string[] = [];
    let next = await stream.next();
    while (!next.done) {
      deltas.push(next.value);
      next = await stream.next();
    }
    expect(deltas).toEqual(['Hel', 'lo there.']);
    expect(next.value).toMatchObject({ text: 'Hello there.', promptTokens: 9, completionTokens: 3, finishReason: 'stop' });
    expect(JSON.parse(String(fetch.mock.calls[0]![1]!.body)).stream).toBe(true);
  });

  it('fails clearly before and during the stream', async () => {
    const drain = async (fetch: (url: string, init?: RequestInit) => Promise<Response>) => {
      const s = provider(fetch).chatStream({ messages: [] });
      for (let n = await s.next(); !n.done; n = await s.next());
    };
    await expect(drain(() => json({ error: 'model not found' }, 404))).rejects.toMatchObject({ code: 'MODEL_NOT_FOUND' });
    await expect(drain(() => Promise.resolve(ndjson([{ message: { content: 'Hi' } }, { error: 'runner crashed' }])))).rejects.toMatchObject({ code: 'UPSTREAM', status: 502 });
    await expect(drain(() => Promise.resolve(ndjson([{ message: { content: '  ' } }, { done: true }])))).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
  });
});
