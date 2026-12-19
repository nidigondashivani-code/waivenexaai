import { beforeEach, describe, expect, it } from '@jest/globals';
import { FakeElevenLabs, PREVIEW_HOST, RESTRICTED_KEY, TEST_KEY } from '#app/services/voice/elevenlabs/elevenlabs.mock.js';
import { VoiceProviderError } from '#app/services/voice/exceptions/voice-provider.error.js';
import { ElevenLabsProvider } from '#app/services/voice/elevenlabs/elevenlabs.provider.js';

const BAD_KEY = ['sk', 'wrong', 'dummy', 'placeholder', '0000'].join('_');

describe('ElevenLabsProvider', () => {
  let api: FakeElevenLabs;
  const make = async (apiKey: string | null = TEST_KEY, extra: Record<string, unknown> = {}) => {
    const p = new ElevenLabsProvider();
    await p.initialize({ apiKey, fetch: api.fetch as typeof fetch, timeoutMs: 1000, ...extra });
    return p;
  };

  beforeEach(() => {
    api = new FakeElevenLabs();
  });

  describe('initialize / status', () => {
    it('requires an API key and rejects base URLs that are not ElevenLabs https hosts', async () => {
      await expect(make(null)).rejects.toMatchObject({ code: 'MISSING_CREDENTIALS' });
      await expect(make(TEST_KEY, { baseUrl: 'http://api.elevenlabs.io' })).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
      await expect(make(TEST_KEY, { baseUrl: 'https://evil.example.com' })).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
      await expect(make(TEST_KEY, { baseUrl: 'https://api.elevenlabs.io.evil.com' })).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
      const eu = await make(TEST_KEY, { baseUrl: 'https://api.eu.residency.elevenlabs.io/' });
      expect(eu.providerStatus()).toMatchObject({ initialized: true, hasCredentials: true, baseUrl: 'https://api.eu.residency.elevenlabs.io' });
    });

    it('refuses calls before initialize()', async () => {
      const p = new ElevenLabsProvider();
      expect(p.providerStatus()).toMatchObject({ initialized: false, hasCredentials: false });
      await expect(p.getVoice('x')).rejects.toMatchObject({ code: 'NOT_INITIALIZED' });
    });

    it('sends the key only in the xi-api-key header, never in the URL', async () => {
      await (await make()).listVoices();
      expect(api.calls[0]!.apiKey).toBe(TEST_KEY);
      expect(api.calls[0]!.url.href).not.toContain(TEST_KEY);
    });
  });

  describe('validateApiKey / testConnection / healthCheck', () => {
    it('validates keys, including restricted keys that cannot read the account', async () => {
      expect(await (await make()).validateApiKey()).toEqual({ valid: true, message: expect.any(String), restricted: false });
      expect(await (await make(RESTRICTED_KEY)).validateApiKey()).toMatchObject({ valid: true, restricted: true });
      expect(await (await make(BAD_KEY)).validateApiKey()).toMatchObject({ valid: false, restricted: false });
    });

    it('reports the account (tier, quota, cloning features) on a connection test and never throws', async () => {
      const r = await (await make()).testConnection();
      expect(r).toMatchObject({
        ok: true,
        message: 'Connected to ElevenLabs (creator plan).',
        account: { tier: 'creator', charactersUsed: 1200, characterLimit: 100_000, features: { instantCloning: true, professionalCloning: true }, voiceLimit: 30 },
      });
      expect(await (await make(BAD_KEY)).testConnection()).toMatchObject({ ok: false, errorCode: 'INVALID_CREDENTIALS', account: null });
      api.failNetwork(/subscription/);
      expect(await (await make()).testConnection()).toMatchObject({ ok: false, errorCode: 'PROVIDER_UNAVAILABLE' });
    });

    it('health: healthy with quota, degraded near the quota, down when unreachable or the key is rejected', async () => {
      const healthy = await (await make()).healthCheck();
      expect(healthy).toMatchObject({ status: 'healthy', quota: { used: 1200, limit: 100_000, unit: 'characters' } });
      expect(healthy.quota!.resetsAt).toBe(new Date(1_900_000_000_000).toISOString());
      api.subscription.character_count = 99_000;
      expect(await (await make()).healthCheck()).toMatchObject({ status: 'degraded', message: 'Character quota almost used up.' });
      api.failNext(/subscription/, 503);
      expect(await (await make()).healthCheck()).toMatchObject({ status: 'down' });
      expect(await (await make(BAD_KEY)).healthCheck()).toMatchObject({ status: 'down' });
      expect(await (await make(RESTRICTED_KEY)).healthCheck()).toMatchObject({ status: 'healthy', quota: null });
    });
  });

  describe('voices', () => {
    it('pages through /v2/voices with a cursor and normalizes voices', async () => {
      const p = await make();
      const first = await p.listVoices({ pageSize: 2 });
      expect(first.voices.map((v) => v.providerVoiceId)).toEqual(['el_rachel', 'el_george']);
      expect(first.nextCursor).toBe('2');
      const second = await p.listVoices({ pageSize: 2, cursor: first.nextCursor });
      expect(second).toMatchObject({ nextCursor: null, voices: [{ providerVoiceId: 'el_priya', language: 'hi-IN', category: 'professional', quality: 'studio' }] });
      expect(first.voices[1]).toMatchObject({ name: 'George', language: 'en-GB', accent: 'British', gender: 'male', age: 'middle_aged', labels: { accent: 'british', use_case: 'conversational' } });
      expect(api.calls[1]!.url.searchParams.get('next_page_token')).toBe('2');
    });

    it('maps a missing voice to VOICE_NOT_FOUND', async () => {
      await expect((await make()).getVoice('nope')).rejects.toMatchObject({ code: 'VOICE_NOT_FOUND', status: 404 });
    });
  });

  describe('speech', () => {
    it('text-to-speech sends model, mapped voice settings, language (v2.5 models only) and prosody context', async () => {
      const p = await make();
      const r = await p.textToSpeech({
        text: 'Hello there. How are you?',
        providerVoiceId: 'el_rachel',
        settings: { stability: 0.3, similarity: 0.9, style: 0.2, speakerBoost: false, speed: 3, pitch: 4, pauseMs: 500 },
        language: 'en-GB',
        model: 'eleven_flash_v2_5',
        previousText: 'Before.',
        nextText: 'After.',
      });
      expect(r.contentType).toBe('audio/mpeg');
      expect(r.audio.length).toBeGreaterThan(100);
      expect(r.requestId).toMatch(/^req_/);
      const call = api.callsTo(/text-to-speech/)[0]!;
      expect(call.url.searchParams.get('output_format')).toBe('mp3_44100_128');
      expect(call.json).toEqual({
        text: 'Hello there. <break time="0.5s" /> How are you?',
        model_id: 'eleven_flash_v2_5',
        voice_settings: { stability: 0.3, similarity_boost: 0.9, style: 0.2, use_speaker_boost: false, speed: 1.2 },
        language_code: 'en',
        previous_text: 'Before.',
        next_text: 'After.',
      });
      await p.textToSpeech({ text: 'Hi', providerVoiceId: 'el_rachel', language: 'en-GB' });
      expect(api.callsTo(/text-to-speech/)[1]!.json).toEqual({ text: 'Hi', model_id: 'eleven_multilingual_v2' });
    });

    it('streams audio from the /stream endpoint with the streaming model', async () => {
      api.streamChunks = 4;
      const s = await (await make()).streamSpeech({ text: 'Streaming test', providerVoiceId: 'el_george' });
      const chunks: Uint8Array[] = [];
      for await (const c of s.stream as unknown as AsyncIterable<Uint8Array>) chunks.push(c);
      expect(chunks.length).toBe(4);
      expect(api.calls[0]!.path).toBe('/v1/text-to-speech/el_george/stream');
      expect(api.calls[0]!.json!.model_id).toBe('eleven_flash_v2_5');
    });

    it('rejects empty text without calling the API', async () => {
      await expect((await make()).textToSpeech({ text: '   ', providerVoiceId: 'el_rachel' })).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
      expect(api.calls).toHaveLength(0);
    });

    it('times out slow responses and cancels on the caller signal', async () => {
      api.responseDelayMs = 200;
      const slow = await make(TEST_KEY, { timeoutMs: 50 });
      await expect(slow.textToSpeech({ text: 'x', providerVoiceId: 'el_rachel' })).rejects.toMatchObject({ code: 'TIMEOUT', status: 504 });
      const p = await make();
      const ctrl = new AbortController();
      const pending = p.textToSpeech({ text: 'x', providerVoiceId: 'el_rachel', signal: ctrl.signal });
      ctrl.abort();
      await expect(pending).rejects.toMatchObject({ code: 'CANCELLED' });
    });

    it('previews with the hosted sample (no characters), else synthesizes', async () => {
      const p = await make();
      const hosted = await p.previewVoice('el_rachel');
      expect(hosted.characters).toBe(0);
      expect(api.calls.map((c) => c.url.origin)).toContain(new URL(PREVIEW_HOST).origin);
      const synthesized = await p.previewVoice('el_priya'); // no hosted sample
      expect(synthesized.characters).toBeGreaterThan(0);
      const custom = await p.previewVoice('el_rachel', 'Custom line');
      expect(custom.characters).toBe('Custom line'.length);
    });

    it('never fetches preview URLs on hosts other than ElevenLabs', async () => {
      api.voices[0]!.preview_url = 'https://169.254.169.254/latest/meta-data';
      const r = await (await make()).previewVoice('el_rachel');
      expect(r.characters).toBeGreaterThan(0);
      expect(api.calls.some((c) => c.url.hostname === '169.254.169.254')).toBe(false);
    });
  });

  describe('cloning', () => {
    it('creates, edits and deletes an instant clone (delete is idempotent)', async () => {
      const p = await make();
      const created = await p.createVoiceClone({ name: 'Founder', description: 'CEO voice', labels: { accent: 'indian' }, removeBackgroundNoise: true, files: [{ name: 'a.mp3', data: new Blob([Buffer.from('abc')]) }] });
      expect(created).toEqual({ providerVoiceId: 'el_clone_1', requiresVerification: false });
      const form = api.callsTo(/voices\/add/)[0]!.form!;
      expect(form.get('remove_background_noise')).toBe('true');
      expect(JSON.parse(String(form.get('labels')))).toEqual({ accent: 'indian' });
      await p.updateVoiceClone('el_clone_1', { description: 'Updated' });
      expect(api.voices.find((v) => v.voice_id === 'el_clone_1')).toMatchObject({ name: 'Founder', description: 'Updated' });
      await p.deleteVoiceClone('el_clone_1');
      await expect(p.deleteVoiceClone('el_clone_1')).resolves.toBeUndefined();
    });

    it('reports plans without cloning as FEATURE_UNAVAILABLE', async () => {
      api.subscription.can_use_instant_voice_cloning = false;
      await expect((await make()).createVoiceClone({ name: 'X', files: [{ name: 'a.mp3', data: new Blob([Buffer.from('a')]) }] })).rejects.toMatchObject({
        code: 'FEATURE_UNAVAILABLE',
        status: 403,
      });
    });
  });

  describe('error mapping', () => {
    const cases: [number, unknown, Record<string, string> | undefined, string, number][] = [
      [401, { detail: { status: 'invalid_api_key' } }, undefined, 'INVALID_CREDENTIALS', 401],
      [401, { detail: { status: 'missing_permissions', message: 'needs voices_write' } }, undefined, 'PERMISSION_DENIED', 403],
      [401, { detail: { status: 'quota_exceeded', message: 'Out of credits' } }, undefined, 'QUOTA_EXCEEDED', 402],
      [429, { detail: { status: 'too_many_concurrent_requests' } }, { 'retry-after': '3' }, 'RATE_LIMITED', 429],
      [422, { detail: [{ msg: 'text too long' }] }, undefined, 'INVALID_REQUEST', 400],
      [500, null, undefined, 'PROVIDER_UNAVAILABLE', 503],
      [418, { detail: 'teapot' }, undefined, 'PROVIDER_ERROR', 502],
    ];
    it.each(cases)('HTTP %i → %s', async (status, body, headers, code, httpStatus) => {
      api.failNext(/text-to-speech/, status, body, headers);
      const err = await (await make()).textToSpeech({ text: 'x', providerVoiceId: 'el_rachel' }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(VoiceProviderError);
      expect(err).toMatchObject({ code, status: httpStatus, providerStatus: status });
      if (status === 429) expect((err as VoiceProviderError).retryAfterSec).toBe(3);
      expect((err as Error).message).not.toContain(TEST_KEY);
    });

    it('maps network failures to PROVIDER_UNAVAILABLE', async () => {
      api.failNetwork(/voices/);
      await expect((await make()).listVoices()).rejects.toMatchObject({ code: 'PROVIDER_UNAVAILABLE', retryable: true });
    });
  });
});
