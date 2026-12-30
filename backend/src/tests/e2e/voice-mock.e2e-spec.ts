// Must be the first import: the configuration is validated once, when the app module loads.
import '../support/elevenlabs-mock-env.js';
import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';

describe('Voice Platform with ELEVENLABS_MOCK (development, e2e)', () => {
  let f: FoundationApp;
  const network = jest.fn();

  beforeAll(async () => {
    f = await createFoundationApp();
    // Nothing may reach the network: the real fetch fails loudly.
    jest.spyOn(globalThis, 'fetch').mockImplementation((async (input: string | URL | Request) => {
      network(String(input instanceof Request ? input.url : input));
      throw new Error('network is not allowed in mock mode');
    }) as typeof fetch);
  });

  afterAll(async () => {
    delete process.env.ELEVENLABS_MOCK;
    delete process.env.ELEVENLABS_MOCK_LATENCY_MS;
    jest.restoreAllMocks();
    await f?.close();
  });

  it('is live without a key, syncs, speaks playable silent MP3 and clones, all without the network', async () => {
    const v = (path: string) => `${f.base}/voice${path}`;
    const list = await f.http.get(v('/providers')).set(f.as(f.owner.token)).expect(200);
    expect(list.body.items[0]).toMatchObject({ key: 'elevenlabs', apiKeySource: 'environment' });
    expect((await f.http.get(v('/library')).set(f.as(f.owner.token)).expect(200)).body.total).toBe(3);

    const preview = await f.http.post(v('/speech')).set(f.as(f.owner.token)).send({ text: 'Preview', voiceId: 'el_rachel' }).expect(200);
    expect(preview.body).toMatchObject({ mode: 'simulated', audioUrl: null, note: expect.stringContaining('browser preview') });

    const gen = await f.http.post(v('/generate')).set(f.as(f.owner.token)).send({ text: 'Welcome to WaiveNexa AI, how can I help you today?', voiceId: 'el_rachel' }).expect(200);
    expect(gen.body).toMatchObject({ mode: 'provider', contentType: 'audio/mpeg' });
    const mp3 = Buffer.from(gen.body.audioUrl.split(',')[1], 'base64');
    expect([...mp3.subarray(0, 4)]).toEqual([0xff, 0xfb, 0x90, 0x64]); // MPEG-1 Layer III frame header
    expect(mp3.length % 417).toBe(0); // whole silent frames
    expect(gen.body.duration).toBeGreaterThan(2); // about as long as the sentence takes to say

    const health = await f.http.get(v('/providers/health')).set(f.as(f.owner.token)).expect(200);
    expect(health.body.overall).toBe('healthy');
    expect((await f.http.get(v('/providers')).set(f.as(f.owner.token))).body.items[0].mode).toBe('live'); // after the first check, as with a real key
    expect(network).not.toHaveBeenCalled();
  });
});
