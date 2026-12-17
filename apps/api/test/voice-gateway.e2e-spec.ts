import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { MailService } from '../src/shared/services/mail/mail.service.js';
import { VoiceGatewayModule } from '../src/modules/voice-platform/gateway/voice-gateway.module.js';
import { createFakePrisma } from './support/fake-prisma.js';
import { createMailMock } from './support/mail-mock.js';

const G = '/api/v1/voice/gateway';
const KEY = 'sk_test_key';

type Call = { url: string; init: RequestInit };

/** Answers like the ElevenLabs API for requests to *.elevenlabs.io; anything else is refused. */
function fakeVendor(calls: Call[]) {
  return (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push({ url, init });
    const { hostname, pathname } = new URL(url);
    if (!hostname.endsWith('elevenlabs.io')) throw new Error(`unexpected network call to ${url}`);
    if (new Headers(init.headers).get('xi-api-key') !== KEY) {
      return Response.json({ detail: { status: 'invalid_api_key', message: 'Invalid API key' } }, { status: 401 });
    }
    const key = `${init.method ?? 'GET'} ${pathname}`;
    if (key === 'GET /v1/user/subscription') return Response.json({ tier: 'creator', character_count: 10, character_limit: 1000 });
    if (key === 'GET /v2/voices') {
      return Response.json({ voices: [{ voice_id: 'v1', name: 'Lena', category: 'premade', labels: { accent: 'british', gender: 'female' } }], has_more: false });
    }
    if (key === 'POST /v1/text-to-speech/v1') return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'audio/mpeg' } });
    if (key === 'POST /v1/text-to-speech/v1/stream') return new Response(new Uint8Array([4, 5, 6, 7]), { headers: { 'content-type': 'audio/mpeg' } });
    if (key === 'POST /v1/speech-to-text') return Response.json({ text: 'Hello', language_code: 'en', words: [{ text: 'Hello', start: 0, end: 0.4, type: 'word' }] });
    if (key === 'POST /v1/voices/add') return Response.json({ voice_id: 'new_clone' });
    if (key === 'DELETE /v1/voices/new_clone') return Response.json({ status: 'ok' });
    return Response.json({ detail: 'not found' }, { status: 404 });
  }) as typeof fetch;
}

describe('Voice gateway (e2e)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const calls: Call[] = [];

  beforeAll(async () => {
    delete process.env.ELEVENLABS_API_KEY;
    // VoiceGatewayModule is imported explicitly so this test does not depend on how VoiceModule wires it.
    const moduleRef = await Test.createTestingModule({ imports: [AppModule, VoiceGatewayModule] })
      .overrideProvider(PrismaService)
      .useValue(createFakePrisma())
      .overrideProvider(MailService)
      .useValue(createMailMock())
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'] });
    configureApp(app, { swagger: false });
    await app.init();
    http = request(app.getHttpServer());
    jest.spyOn(globalThis, 'fetch').mockImplementation(fakeVendor(calls));
  });

  beforeEach(() => {
    calls.length = 0;
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await app?.close();
  });

  const withKey = { 'x-voice-provider-key': KEY };

  it('is public: answers without a session, with no-store and the gateway error body', async () => {
    const res = await http.get(`${G}/elevenlabs/nope`).expect(404);
    expect(res.body).toEqual({ statusCode: 404, code: 'NOT_FOUND', message: 'Unknown voice gateway route.' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('routes by method, operation and depth', async () => {
    await http.get(`${G}/elevenlabs`).expect(404);
    await http.post(`${G}/elevenlabs/voices`).set(withKey).expect(404); // wrong method
    await http.get(`${G}/elevenlabs/voices/a/b`).set(withKey).expect(404); // too deep
    const unsupported = await http.post(`${G}/azure/test`).expect(501);
    expect(unsupported.body).toEqual({ statusCode: 501, code: 'UNSUPPORTED', message: 'The Azure AI Speech provider is not available yet.' });
    const unknown = await http.post(`${G}/acme/test`).expect(501);
    expect(unknown.body.message).toBe('The acme provider is not available yet.');
    expect(calls).toHaveLength(0);
  });

  it('answers test/health without a key instead of failing, and rejects other calls', async () => {
    expect((await http.post(`${G}/elevenlabs/test`).expect(200)).body).toEqual({ ok: false, message: 'No API key configured.', latencyMs: null, account: null });
    expect((await http.post(`${G}/elevenlabs/health`).expect(200)).body).toEqual({ status: 'down', message: 'No API key configured.', latencyMs: null, quota: null });
    const missing = await http.get(`${G}/elevenlabs/voices`).expect(400);
    expect(missing.body).toEqual({ statusCode: 400, code: 'MISSING_CREDENTIALS', message: 'Add an ElevenLabs API key to use live voices.' });
    expect(calls).toHaveLength(0);
  });

  it('only sends credentials to allow-listed https provider hosts', async () => {
    const bad = async (baseUrl: string, message: string) => {
      const res = await http.post(`${G}/elevenlabs/test`).set({ ...withKey, 'x-voice-provider-config': JSON.stringify({ baseUrl }) }).expect(400);
      expect(res.body).toEqual({ statusCode: 400, code: 'INVALID_REQUEST', message });
    };
    await bad('https://evil.example.com', 'The base URL must be an https ElevenLabs API host.');
    await bad('http://api.elevenlabs.io', 'The base URL must be an https ElevenLabs API host.');
    await bad('not a url', 'The base URL is not a valid URL.');
    const header = await http.post(`${G}/elevenlabs/test`).set({ ...withKey, 'x-voice-provider-config': '{oops' }).expect(400);
    expect(header.body.message).toBe('Invalid provider configuration header.');
    expect(calls).toHaveLength(0);

    const ok = await http.post(`${G}/elevenlabs/test`).set({ ...withKey, 'x-voice-provider-config': JSON.stringify({ baseUrl: 'https://api.eu.residency.elevenlabs.io/' }) }).expect(200);
    expect(ok.body).toMatchObject({ ok: true, account: { tier: 'creator', charactersUsed: 10, characterLimit: 1000 } });
    expect(calls[0]!.url).toBe('https://api.eu.residency.elevenlabs.io/v1/user/subscription');
  });

  it('limits text and requires a voice', async () => {
    const tooLong = await http.post(`${G}/elevenlabs/tts`).set(withKey).send({ providerVoiceId: 'v1', text: 'a'.repeat(5001) }).expect(400);
    expect(tooLong.body).toEqual({ statusCode: 400, code: 'INVALID_REQUEST', message: 'Text is limited to 5000 characters per request.' });
    const noVoice = await http.post(`${G}/elevenlabs/tts`).set(withKey).send({ text: 'hi' }).expect(400);
    expect(noVoice.body.message).toBe('providerVoiceId is required.');
    expect(calls).toHaveLength(0);
  });

  it('synthesizes speech with metering headers', async () => {
    const res = await http
      .post(`${G}/elevenlabs/tts`)
      .set(withKey)
      .send({ providerVoiceId: 'v1', text: 'Hello there', language: 'en-GB' })
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect([...(res.body as Buffer)]).toEqual([1, 2, 3]);
    expect(res.headers['content-type']).toBe('audio/mpeg');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-voice-characters']).toBe('11');
    expect(res.headers['x-voice-latency-ms']).toMatch(/^\d+$/);
    expect(calls[0]!.url).toBe('https://api.elevenlabs.io/v1/text-to-speech/v1?output_format=mp3_44100_128');
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ text: 'Hello there', model_id: 'eleven_multilingual_v2' });
  });

  it('streams speech', async () => {
    const res = await http
      .post(`${G}/elevenlabs/stream`)
      .set(withKey)
      .send({ providerVoiceId: 'v1', text: 'Hello' })
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect([...(res.body as Buffer)]).toEqual([4, 5, 6, 7]);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('lists voices, transcribes uploads and manages clones', async () => {
    const voices = await http.get(`${G}/elevenlabs/voices?search=lena`).set(withKey).expect(200);
    expect(voices.body.voices[0]).toMatchObject({ providerVoiceId: 'v1', name: 'Lena', language: 'en-GB', gender: 'female' });
    expect(calls[0]!.url).toContain('search=lena');

    const stt = await http.post(`${G}/elevenlabs/stt`).set(withKey).attach('file', Buffer.from([0, 1, 2]), 'a.webm').field('language', 'en-US').expect(200);
    expect(stt.body).toEqual({ text: 'Hello', language: 'en', languageProbability: null, words: [{ text: 'Hello', startSec: 0, endSec: 0.4, speaker: null }] });
    await http.post(`${G}/elevenlabs/stt`).set(withKey).field('language', 'en').expect(400);

    await http.post(`${G}/elevenlabs/clones`).set(withKey).attach('files', Buffer.from([1]), 's.webm').expect(400); // unnamed
    const clone = await http.post(`${G}/elevenlabs/clones`).set(withKey).field('name', 'Me').attach('files', Buffer.from([1]), 's.webm').expect(201);
    expect(clone.body).toEqual({ providerVoiceId: 'new_clone', requiresVerification: false });
    expect((await http.delete(`${G}/elevenlabs/clones/new_clone`).set(withKey).expect(200)).body).toEqual({ success: true });
  });

  it('uses ELEVENLABS_API_KEY outside production when no key is forwarded', async () => {
    process.env.ELEVENLABS_API_KEY = KEY;
    try {
      const res = await http.post(`${G}/elevenlabs/test`).expect(200);
      expect(res.body.ok).toBe(true);
    } finally {
      delete process.env.ELEVENLABS_API_KEY;
    }
  });
});
