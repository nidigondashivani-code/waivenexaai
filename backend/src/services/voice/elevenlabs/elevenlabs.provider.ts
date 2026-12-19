/**
 * ElevenLabs adapter: implements VoiceProvider over the ElevenLabs REST API with plain fetch (no
 * SDK), so nothing else in the platform depends on ElevenLabs. Server side only: the API key never
 * leaves this process.
 */
import { VoiceProviderError } from '#app/services/voice/exceptions/voice-provider.error.js';
import type {
  ApiKeyValidation,
  AudioStream,
  CloneRequest,
  CloneResult,
  CloneUpdate,
  ProviderAccount,
  ProviderCapability,
  ProviderConfig,
  ProviderConnectionResult,
  ProviderHealthResult,
  ProviderRuntimeStatus,
  ProviderVoice,
  SynthesisRequest,
  SynthesizedAudio,
  VoicePage,
  VoiceProvider,
  VoiceProviderFactory,
} from '#app/interfaces/voice/voice-provider.interface.js';
import { contentTypeOf } from '#app/utils/voice/audio.js';
import { applySentencePauses, languageCode } from '#app/utils/voice/text.js';
import { ELEVENLABS_DEFINITION as DEF } from './elevenlabs.definition.js';
import { errorDetail, toProviderVoice, toVoiceSettings, type ElevenLabsSubscription, type ElevenLabsVoice } from './elevenlabs.mapper.js';

const PREVIEW_TEXT = 'Hi there! This is a quick preview of my voice. How can I help you today?';
/** Models that accept `language_code`. */
const LANGUAGE_ENFORCING = /v2_5|v3/;
/** Hosts ElevenLabs serves voice preview samples from. */
const PREVIEW_HOSTS = /^(storage\.googleapis\.com|([a-z0-9-]+\.)*elevenlabs\.io)$/;
const SLOW_MS = 2500;

interface ResolvedConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  streamingModel: string;
  outputFormat: string;
  timeoutMs: number;
  fetch: typeof fetch;
}

export class ElevenLabsProvider implements VoiceProvider {
  readonly key = 'elevenlabs' as const;
  readonly name = DEF.name;
  readonly capabilities: ReadonlySet<ProviderCapability> = new Set(DEF.capabilities);

  private config: ResolvedConfig | null = null;

  async initialize(config: ProviderConfig): Promise<void> {
    const apiKey = config.apiKey?.trim();
    if (!apiKey) throw new VoiceProviderError('MISSING_CREDENTIALS', 'Add an ElevenLabs API key to use live voices.', 424);
    let baseUrl = DEF.defaultBaseUrl;
    if (config.baseUrl) {
      let url: URL;
      try {
        url = new URL(config.baseUrl);
      } catch {
        throw new VoiceProviderError('INVALID_REQUEST', 'The ElevenLabs base URL is not a valid URL.', 400);
      }
      if (url.protocol !== 'https:' || !DEF.allowedHosts!.test(url.hostname)) {
        throw new VoiceProviderError('INVALID_REQUEST', 'The base URL must be an https ElevenLabs API host.', 400);
      }
      baseUrl = url.origin;
    }
    this.config = {
      apiKey,
      baseUrl,
      model: config.model || DEF.defaultModel,
      streamingModel: config.streamingModel || DEF.defaultStreamingModel,
      outputFormat: config.outputFormat || DEF.defaultOutputFormat,
      timeoutMs: config.timeoutMs ?? 30_000,
      fetch: config.fetch ?? ((...args) => fetch(...args)),
    };
  }

  providerStatus(): ProviderRuntimeStatus {
    return {
      key: this.key,
      name: this.name,
      initialized: !!this.config,
      hasCredentials: !!this.config?.apiKey,
      baseUrl: this.config?.baseUrl ?? null,
      capabilities: [...this.capabilities],
    };
  }

  /* ---------------------------------------------------------------- account */

  async validateApiKey(): Promise<ApiKeyValidation> {
    try {
      await this.subscription();
      return { valid: true, message: 'The API key is valid.', restricted: false };
    } catch (e) {
      if (!(e instanceof VoiceProviderError)) throw e;
      // Restricted keys may not read the account, but can still list voices and synthesize.
      if (e.code === 'PERMISSION_DENIED') {
        await this.json('GET', '/v2/voices?page_size=1');
        return { valid: true, message: 'The API key is valid but restricted: account details and quota are not readable.', restricted: true };
      }
      if (e.code === 'INVALID_CREDENTIALS') return { valid: false, message: e.message, restricted: false };
      throw e;
    }
  }

  async testConnection(): Promise<ProviderConnectionResult> {
    const started = Date.now();
    try {
      const validation = await this.validateApiKey();
      if (!validation.valid) return { ok: false, message: validation.message, latencyMs: Date.now() - started, account: null, errorCode: 'INVALID_CREDENTIALS' };
      const account = validation.restricted ? null : toAccount(await this.subscription());
      const tier = account?.tier ? ` (${account.tier} plan)` : '';
      return {
        ok: true,
        message: validation.restricted ? `Connected to ElevenLabs with a restricted key.` : `Connected to ElevenLabs${tier}.`,
        latencyMs: Date.now() - started,
        account,
      };
    } catch (e) {
      const err = e instanceof VoiceProviderError ? e : new VoiceProviderError('PROVIDER_ERROR', 'ElevenLabs connection test failed.');
      return { ok: false, message: err.message, latencyMs: Date.now() - started, account: null, errorCode: err.code };
    }
  }

  async healthCheck(): Promise<ProviderHealthResult> {
    const started = Date.now();
    try {
      let sub: ElevenLabsSubscription | null = null;
      try {
        sub = await this.subscription();
      } catch (e) {
        if (!(e instanceof VoiceProviderError) || e.code !== 'PERMISSION_DENIED') throw e;
        await this.json('GET', '/v2/voices?page_size=1');
      }
      const latencyMs = Date.now() - started;
      const used = sub?.character_count ?? 0;
      const limit = sub?.character_limit ?? 0;
      const nearlyOut = limit > 0 && used / limit >= 0.95;
      const slow = latencyMs > SLOW_MS;
      return {
        status: nearlyOut || slow ? 'degraded' : 'healthy',
        message: nearlyOut ? 'Character quota almost used up.' : slow ? 'Responding slowly.' : 'Operational.',
        latencyMs,
        quota: limit
          ? { used, limit, unit: 'characters', resetsAt: sub?.next_character_count_reset_unix ? new Date(sub.next_character_count_reset_unix * 1000).toISOString() : null }
          : null,
      };
    } catch (e) {
      const err = e instanceof VoiceProviderError ? e : new VoiceProviderError('PROVIDER_ERROR', 'ElevenLabs health check failed.');
      const down = err.code === 'PROVIDER_UNAVAILABLE' || err.code === 'TIMEOUT' || err.code === 'INVALID_CREDENTIALS';
      return { status: down ? 'down' : 'degraded', message: err.message, latencyMs: Date.now() - started, quota: null };
    }
  }

  private subscription() {
    return this.json<ElevenLabsSubscription>('GET', '/v1/user/subscription');
  }

  /* ----------------------------------------------------------------- voices */

  async listVoices(query: { search?: string; pageSize?: number; cursor?: string | null } = {}): Promise<VoicePage> {
    const params = new URLSearchParams({ page_size: String(Math.min(Math.max(query.pageSize ?? 100, 1), 100)), include_total_count: 'false' });
    if (query.search) params.set('search', query.search);
    if (query.cursor) params.set('next_page_token', query.cursor);
    const page = await this.json<{ voices: ElevenLabsVoice[]; has_more?: boolean; next_page_token?: string | null }>('GET', `/v2/voices?${params}`);
    return { voices: (page.voices ?? []).map(toProviderVoice), nextCursor: page.has_more && page.next_page_token ? page.next_page_token : null };
  }

  async getVoice(providerVoiceId: string): Promise<ProviderVoice> {
    return toProviderVoice(await this.json<ElevenLabsVoice>('GET', `/v1/voices/${encodeURIComponent(providerVoiceId)}`));
  }

  /* ----------------------------------------------------------------- speech */

  private speechBody(req: SynthesisRequest, model: string) {
    const text = applySentencePauses(req.text, req.settings?.pauseMs ?? 0);
    if (!text.trim()) throw new VoiceProviderError('INVALID_REQUEST', 'Enter some text to speak.', 400);
    const body: Record<string, unknown> = { text, model_id: model };
    const vs = toVoiceSettings(req.settings);
    if (vs) body.voice_settings = vs;
    const lang = languageCode(req.language);
    if (lang && LANGUAGE_ENFORCING.test(model)) body.language_code = lang;
    if (req.previousText) body.previous_text = req.previousText;
    if (req.nextText) body.next_text = req.nextText;
    return body;
  }

  private speechPath(req: SynthesisRequest, stream: boolean) {
    const format = req.outputFormat ?? this.cfg().outputFormat;
    return `/v1/text-to-speech/${encodeURIComponent(req.providerVoiceId)}${stream ? '/stream' : ''}?output_format=${encodeURIComponent(format)}`;
  }

  async textToSpeech(req: SynthesisRequest): Promise<SynthesizedAudio> {
    const started = Date.now();
    const format = req.outputFormat ?? this.cfg().outputFormat;
    const body = JSON.stringify(this.speechBody(req, req.model ?? this.cfg().model));
    const res = await this.send('POST', this.speechPath(req, false), body, { accept: contentTypeOf(format), signal: req.signal });
    const audio = Buffer.from(await res.arrayBuffer());
    if (!audio.length) throw new VoiceProviderError('PROVIDER_ERROR', 'ElevenLabs returned no audio.');
    return {
      audio,
      contentType: res.headers.get('content-type') ?? contentTypeOf(format),
      characters: req.text.length,
      latencyMs: Date.now() - started,
      requestId: res.headers.get('request-id'),
    };
  }

  async streamSpeech(req: SynthesisRequest): Promise<AudioStream> {
    const started = Date.now();
    const format = req.outputFormat ?? this.cfg().outputFormat;
    const body = JSON.stringify(this.speechBody(req, req.model ?? this.cfg().streamingModel));
    const res = await this.send('POST', this.speechPath(req, true), body, { accept: contentTypeOf(format), signal: req.signal });
    if (!res.body) throw new VoiceProviderError('PROVIDER_ERROR', 'ElevenLabs returned no audio stream.');
    return { stream: res.body, contentType: res.headers.get('content-type') ?? contentTypeOf(format), latencyMs: Date.now() - started, requestId: res.headers.get('request-id') };
  }

  async previewVoice(providerVoiceId: string, text?: string, signal?: AbortSignal): Promise<SynthesizedAudio> {
    // Prefer the hosted sample: free, no characters used.
    if (!text) {
      const voice = await this.getVoice(providerVoiceId);
      const hosted = voice.previewUrl ? new URL(voice.previewUrl) : null;
      if (hosted && hosted.protocol === 'https:' && PREVIEW_HOSTS.test(hosted.hostname)) {
        const started = Date.now();
        try {
          const res = await this.cfg().fetch(hosted, { signal: signal ?? AbortSignal.timeout(this.cfg().timeoutMs) });
          if (res.ok) {
            return { audio: Buffer.from(await res.arrayBuffer()), contentType: res.headers.get('content-type') ?? 'audio/mpeg', characters: 0, latencyMs: Date.now() - started, requestId: null };
          }
        } catch {
          /* fall back to synthesis */
        }
      }
    }
    return this.textToSpeech({ providerVoiceId, text: text ?? PREVIEW_TEXT, model: this.cfg().streamingModel, signal });
  }

  /* ---------------------------------------------------------------- cloning */

  async createVoiceClone(request: CloneRequest): Promise<CloneResult> {
    if (!request.files.length) throw new VoiceProviderError('INVALID_REQUEST', 'Add at least one audio sample.', 400);
    const form = new FormData();
    form.append('name', request.name);
    if (request.description) form.append('description', request.description);
    if (request.labels && Object.keys(request.labels).length) form.append('labels', JSON.stringify(request.labels));
    if (request.removeBackgroundNoise) form.append('remove_background_noise', 'true');
    for (const f of request.files) form.append('files', f.data, f.name);
    const res = await this.json<{ voice_id: string; requires_verification?: boolean }>('POST', '/v1/voices/add', form);
    if (!res.voice_id) throw new VoiceProviderError('PROVIDER_ERROR', 'ElevenLabs did not return the new voice id.');
    return { providerVoiceId: res.voice_id, requiresVerification: !!res.requires_verification };
  }

  async updateVoiceClone(providerVoiceId: string, update: CloneUpdate): Promise<void> {
    if (update.name === undefined && update.description === undefined && update.labels === undefined) return;
    const current = update.name === undefined ? await this.getVoice(providerVoiceId) : null;
    const form = new FormData();
    form.append('name', update.name ?? current!.name);
    if (update.description !== undefined) form.append('description', update.description);
    if (update.labels) form.append('labels', JSON.stringify(update.labels));
    await this.json('POST', `/v1/voices/${encodeURIComponent(providerVoiceId)}/edit`, form);
  }

  async deleteVoiceClone(providerVoiceId: string): Promise<void> {
    try {
      await this.json('DELETE', `/v1/voices/${encodeURIComponent(providerVoiceId)}`);
    } catch (e) {
      // Already gone at the provider: deleting is idempotent.
      if (e instanceof VoiceProviderError && e.code === 'VOICE_NOT_FOUND') return;
      throw e;
    }
  }

  /* -------------------------------------------------------------------- http */

  private cfg(): ResolvedConfig {
    if (!this.config) throw new VoiceProviderError('NOT_INITIALIZED', 'ElevenLabs adapter used before initialize().', 500);
    return this.config;
  }

  private async json<T = unknown>(method: string, path: string, body?: RequestInit['body']): Promise<T> {
    const res = await this.send(method, path, body, { accept: 'application/json' });
    const text = await res.text();
    try {
      return (text ? JSON.parse(text) : {}) as T;
    } catch {
      throw new VoiceProviderError('PROVIDER_ERROR', 'ElevenLabs returned an unreadable response.');
    }
  }

  /**
   * One HTTP call. The timeout covers the time to response headers; audio streams then flow without
   * a deadline (the caller's signal still cancels them).
   */
  private async send(method: string, path: string, body: RequestInit['body'], opts: { accept: string; signal?: AbortSignal }): Promise<Response> {
    const cfg = this.cfg();
    if (opts.signal?.aborted) throw new VoiceProviderError('CANCELLED', 'The request was cancelled.', 499);
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, cfg.timeoutMs);
    const onAbort = () => controller.abort();
    opts.signal?.addEventListener('abort', onAbort, { once: true });
    const headers: Record<string, string> = { 'xi-api-key': cfg.apiKey, accept: opts.accept };
    if (typeof body === 'string') headers['content-type'] = 'application/json';
    let res: Response;
    try {
      res = await cfg.fetch(`${cfg.baseUrl}${path}`, { method, headers, body, signal: controller.signal });
    } catch (e) {
      opts.signal?.removeEventListener('abort', onAbort);
      if (timedOut) throw new VoiceProviderError('TIMEOUT', 'ElevenLabs did not respond in time.', 504);
      if (opts.signal?.aborted || (e as Error).name === 'AbortError') throw new VoiceProviderError('CANCELLED', 'The request was cancelled.', 499);
      throw new VoiceProviderError('PROVIDER_UNAVAILABLE', 'Could not reach ElevenLabs.', 503);
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      opts.signal?.removeEventListener('abort', onAbort);
      throw await toError(res);
    }
    return res;
  }
}

function toAccount(sub: ElevenLabsSubscription): ProviderAccount {
  return {
    tier: sub.tier ?? null,
    charactersUsed: sub.character_count ?? null,
    characterLimit: sub.character_limit ?? null,
    features: { instantCloning: sub.can_use_instant_voice_cloning ?? null, professionalCloning: sub.can_use_professional_voice_cloning ?? null },
    voiceLimit: sub.voice_limit ?? null,
  };
}

/** ElevenLabs HTTP failure → provider-neutral error. */
export async function toError(res: Response): Promise<VoiceProviderError> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON */
  }
  const { status, message } = errorDetail(body);
  const s = res.status;
  const retryAfter = Number(res.headers.get('retry-after'));
  const retryAfterSec = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null;
  if (status === 'quota_exceeded') return new VoiceProviderError('QUOTA_EXCEEDED', message ?? 'ElevenLabs character quota exceeded.', 402, s);
  if (status === 'missing_permissions') return new VoiceProviderError('PERMISSION_DENIED', message ?? 'The ElevenLabs API key lacks permission for this action.', 403, s);
  if (status && /can_not_use|cannot_use|not_allowed|upgrade|voice_limit_reached|subscription/i.test(status)) {
    return new VoiceProviderError('FEATURE_UNAVAILABLE', message ?? 'This feature is not available on the ElevenLabs plan.', 403, s);
  }
  if (s === 401 || status === 'invalid_api_key') return new VoiceProviderError('INVALID_CREDENTIALS', 'ElevenLabs rejected the API key.', 401, s);
  if (s === 403) return new VoiceProviderError('PERMISSION_DENIED', message ?? 'The API key lacks permission for this action.', 403, s);
  if (s === 404 || status === 'voice_not_found') return new VoiceProviderError('VOICE_NOT_FOUND', message ?? 'Voice not found at ElevenLabs.', 404, s);
  if (s === 429) {
    // ElevenLabs uses 429 both for rate limits and for too many concurrent requests.
    return new VoiceProviderError('RATE_LIMITED', message ?? 'Too many requests to ElevenLabs. Try again shortly.', 429, s, retryAfterSec);
  }
  if (s === 400 || s === 422) return new VoiceProviderError('INVALID_REQUEST', message ?? 'ElevenLabs rejected the request.', 400, s);
  if (s >= 500) return new VoiceProviderError('PROVIDER_UNAVAILABLE', 'ElevenLabs is having problems. Try again shortly.', 503, s, retryAfterSec);
  return new VoiceProviderError('PROVIDER_ERROR', message ?? `ElevenLabs error (${s}).`, 502, s);
}

export const elevenLabsFactory: VoiceProviderFactory = {
  definition: DEF,
  create: () => new ElevenLabsProvider(),
};
