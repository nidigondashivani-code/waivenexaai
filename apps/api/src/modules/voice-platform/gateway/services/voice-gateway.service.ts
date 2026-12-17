/**
 * Voice gateway: runs provider adapters for callers that hold tenant credentials themselves and
 * forward them per request in `x-voice-provider-key` / `x-voice-provider-config` (in development
 * an `ELEVENLABS_API_KEY` environment variable can stand in). Ported from the web app's Next.js
 * route (`/api/voice/providers/:key/*`) with identical semantics; the controller only adapts HTTP.
 */
import { Injectable } from '@nestjs/common';
import { VoiceProviderError } from '#modules/voice-platform/services/exceptions/voice-provider.error.js';
import type {
  GatewayCall,
  GatewayProviderConfig,
  GatewayReply,
  GatewaySynthesisRequest,
} from '../models/interfaces/gateway-provider.interface.js';
import { GatewayEnv } from './providers/gateway-env.provider.js';
import { GatewayProviderRegistry } from './providers/gateway-provider.registry.js';
import {
  GATEWAY_ALLOWED_HOSTS,
  GATEWAY_MAX_TEXT,
  GATEWAY_MAX_UPLOAD_BYTES,
  GATEWAY_ROUTES,
  PROVIDER_CONFIG_HEADER,
  PROVIDER_KEY_HEADER,
} from '../models/constants/voice-gateway.constants.js';

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

const json = (body: unknown, status = 200): GatewayReply => ({ kind: 'json', status, body });
const fail = (status: number, code: string, message: string) => json({ statusCode: status, code, message }, status);

@Injectable()
export class VoiceGatewayService {
  constructor(
    private readonly env: GatewayEnv,
    private readonly registry: GatewayProviderRegistry,
  ) {}

  /** Handles one gateway call. Never throws: every failure becomes a `{statusCode, code, message}` reply. */
  async handle(call: GatewayCall): Promise<GatewayReply> {
    if (this.env.disabled) return fail(404, 'NOT_FOUND', 'Not found.');
    const { segments } = call;
    const [key, op, id] = segments;
    if (!key || !op) return fail(404, 'NOT_FOUND', 'Unknown voice gateway route.');
    if (!this.registry.has(key)) return fail(501, 'UNSUPPORTED', `The ${this.registry.displayName(key)} provider is not available yet.`);
    const route = `${call.method.toUpperCase()} ${op}${id ? '/:id' : ''}`;
    if (!GATEWAY_ROUTES.has(route) || segments.length > 3) return fail(404, 'NOT_FOUND', 'Unknown voice gateway route.');

    try {
      const config = this.readConfig(call, key);
      // A connection test without credentials is an answer, not an error.
      if (route === 'POST test' && !config.apiKey) return json({ ok: false, message: 'No API key configured.', latencyMs: null, account: null });
      if (route === 'POST health' && !config.apiKey) return json({ status: 'down', message: 'No API key configured.', latencyMs: null, quota: null });
      const provider = await this.registry.create(key, config);

      switch (route) {
        case 'POST test':
          return json(await provider.testConnection());
        case 'POST health':
          return json(await provider.healthCheck());
        case 'GET voices':
          return json({ voices: await provider.getVoices({ search: call.query('search') }) });
        case 'GET voices/:id':
          return json(await provider.getVoice(id!));
        case 'POST tts': {
          const r = await provider.textToSpeech(await this.readSynthesis(call));
          return { kind: 'audio', data: r.audio, contentType: r.contentType, characters: r.characters, latencyMs: r.latencyMs };
        }
        case 'POST stream': {
          const r = await provider.streamSpeech(await this.readSynthesis(call));
          return { kind: 'stream', stream: r.stream, contentType: r.contentType, latencyMs: r.latencyMs };
        }
        case 'POST preview': {
          const body = (await call.json().catch(() => ({}))) as { providerVoiceId?: string; text?: string };
          if (!body.providerVoiceId) throw new VoiceProviderError('INVALID_REQUEST', 'providerVoiceId is required.', 400);
          const r = await provider.previewVoice(body.providerVoiceId, body.text?.slice(0, GATEWAY_MAX_TEXT));
          return { kind: 'audio', data: r.audio, contentType: r.contentType, characters: r.characters, latencyMs: r.latencyMs };
        }
        case 'POST stt': {
          const form = await call.formData();
          const file = form.get('file');
          if (!(file instanceof Blob)) throw new VoiceProviderError('INVALID_REQUEST', 'Attach an audio file.', 400);
          if (file.size > GATEWAY_MAX_UPLOAD_BYTES) throw new VoiceProviderError('INVALID_REQUEST', 'Audio files are limited to 25 MB.', 413);
          return json(
            await provider.speechToText({
              audio: file,
              fileName: (file as File).name,
              language: str(form.get('language')),
              diarize: form.get('diarize') === 'true',
            }),
          );
        }
        case 'POST clones': {
          const form = await call.formData();
          const files = form.getAll('files').filter((f): f is File => f instanceof Blob);
          const total = files.reduce((n, f) => n + f.size, 0);
          if (total > GATEWAY_MAX_UPLOAD_BYTES) throw new VoiceProviderError('INVALID_REQUEST', 'Samples are limited to 25 MB in total.', 413);
          const name = str(form.get('name'));
          if (!name) throw new VoiceProviderError('INVALID_REQUEST', 'Name the voice.', 400);
          let labels: Record<string, string> | undefined;
          const rawLabels = form.get('labels');
          if (typeof rawLabels === 'string' && rawLabels) labels = JSON.parse(rawLabels) as Record<string, string>;
          return json(
            await provider.createVoiceClone({
              name,
              description: str(form.get('description')),
              labels,
              removeBackgroundNoise: form.get('removeBackgroundNoise') === 'true',
              files: files.map((f) => ({ name: f.name || 'sample.webm', data: f })),
            }),
            201,
          );
        }
        case 'DELETE clones/:id':
          await provider.deleteVoiceClone(id!);
          return json({ success: true });
        default:
          return fail(404, 'NOT_FOUND', 'Unknown voice gateway route.');
      }
    } catch (e) {
      if (e instanceof VoiceProviderError) return fail(e.status, e.code, e.message);
      if (e instanceof SyntaxError) return fail(400, 'INVALID_REQUEST', 'Malformed request body.');
      return fail(500, 'INTERNAL_ERROR', 'The voice gateway failed unexpectedly.');
    }
  }

  /** Credentials and settings forwarded by the caller; the base URL may only point at the provider's own API hosts. */
  private readConfig(call: GatewayCall, key: string): GatewayProviderConfig {
    let extra: Partial<GatewayProviderConfig> = {};
    const raw = call.header(PROVIDER_CONFIG_HEADER);
    if (raw) {
      try {
        extra = JSON.parse(raw) as Partial<GatewayProviderConfig>;
      } catch {
        throw new VoiceProviderError('INVALID_REQUEST', 'Invalid provider configuration header.', 400);
      }
    }
    if (extra.baseUrl) {
      let url: URL;
      try {
        url = new URL(extra.baseUrl);
      } catch {
        throw new VoiceProviderError('INVALID_REQUEST', 'The base URL is not a valid URL.', 400);
      }
      const allowed = GATEWAY_ALLOWED_HOSTS[key];
      if (url.protocol !== 'https:' || !allowed?.test(url.hostname)) {
        throw new VoiceProviderError('INVALID_REQUEST', `The base URL must be an https ${this.registry.displayName(key)} API host.`, 400);
      }
      extra.baseUrl = url.origin;
    }
    const apiKey = call.header(PROVIDER_KEY_HEADER) || this.env.fallbackApiKey(key) || null;
    return {
      apiKey,
      baseUrl: extra.baseUrl,
      model: str(extra.model),
      streamingModel: str(extra.streamingModel),
      sttModel: str(extra.sttModel),
      outputFormat: str(extra.outputFormat),
      timeoutMs: typeof extra.timeoutMs === 'number' ? Math.min(Math.max(extra.timeoutMs, 1000), 120_000) : undefined,
    };
  }

  private async readSynthesis(call: GatewayCall): Promise<GatewaySynthesisRequest> {
    const body = (await call.json().catch(() => null)) as Partial<GatewaySynthesisRequest> | null;
    if (!body || typeof body.providerVoiceId !== 'string' || !body.providerVoiceId) {
      throw new VoiceProviderError('INVALID_REQUEST', 'providerVoiceId is required.', 400);
    }
    const text = typeof body.text === 'string' ? body.text : '';
    if (text.length > GATEWAY_MAX_TEXT) throw new VoiceProviderError('INVALID_REQUEST', `Text is limited to ${GATEWAY_MAX_TEXT} characters per request.`, 400);
    return {
      providerVoiceId: body.providerVoiceId,
      text,
      settings: body.settings,
      language: str(body.language),
      model: str(body.model),
      outputFormat: str(body.outputFormat),
    };
  }
}
