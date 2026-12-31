import { describe, expect, it, jest } from '@jest/globals';
import { OllamaProvider } from '#app/services/ai/llm/ollama.provider.js';
import { OpenAiProvider } from '#app/services/ai/llm/openai.provider.js';

const request = { messages: [], maxTokens: 160 };
const rejected = () => Response.json({ error: { message: 'You requested up to 160 tokens, but can only afford 64.' } }, { status: 402 });
const config = { baseUrl: 'https://example.invalid/v1', model: 'test', apiKey: 'test', timeoutMs: 5000 };

describe('agent provider billing', () => {
  it('retries a refused completion once with the explicit lower budget', async () => {
    const fetch = jest.fn<typeof globalThis.fetch>().mockResolvedValueOnce(rejected())
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: 'Hello' } }] }));
    const provider = new OpenAiProvider({ ...config, fetch });
    await expect(provider.chat(request)).resolves.toMatchObject({ text: 'Hello' });
    expect(fetch.mock.calls.map(([,init]) => JSON.parse(String(init?.body)).max_tokens)).toEqual([160,64]);
    expect(request.maxTokens).toBe(160);
  });

  it('stops after a second rejection before any streamed output', async () => {
    const fetch = jest.fn<typeof globalThis.fetch>().mockImplementation(async () => rejected());
    const provider = new OpenAiProvider({ ...config, fetch });
    await expect(provider.chatStream(request).next()).rejects.toMatchObject({ code: 'PROVIDER_BILLING', status: 503 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each(['ollama','openai'])('keeps %s billing failures separate from wallet failures', async kind => {
    const fetch = jest.fn<typeof globalThis.fetch>().mockImplementation(async () =>
      Response.json({ error: { message: 'private billing detail' } }, { status: 402 }));
    const provider = kind === 'ollama' ? new OllamaProvider({ ...config, baseUrl: 'https://ollama.com', fetch })
      : new OpenAiProvider({ ...config, fetch });
    await expect(provider.chat(request)).rejects.toMatchObject({
      status: 503, code: 'PROVIDER_BILLING', message: expect.not.stringContaining('private billing detail'),
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
