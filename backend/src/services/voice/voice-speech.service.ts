import { HttpException } from '#app/utils/http-exceptions.js';
import { Logger } from '#app/logs/logger.js';
import { AppConfigService } from '#app/config/app-config.service.js';
import type { PreviewDto, SpeechDto } from '#app/dto/voice/speech.dto.js';
import { toVoiceHttpException, voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import { VoiceSpeechRepository } from '#app/repositories/voice/voice-speech.repository.js';
import { asVoiceProviderError, VoiceProviderError } from '#app/services/voice/exceptions/voice-provider.error.js';
import { DEFAULT_VOICE_SETTINGS, type VoiceSettings } from '#app/interfaces/voice/voice-provider.interface.js';
import { contentTypeOf, estimateDurationSec } from '#app/utils/voice/audio.js';
import type { AudioSink } from '#app/utils/voice/stream-sink.js';
import { applyPronunciation, chunkText, normalizeText, type PronunciationRule } from '#app/utils/voice/text.js';
import { keyFromDb, readRules, readSettings, voiceRef, type ProviderRow, type VoiceRow } from '#app/helpers/voice/views.js';
import { VoiceLibraryService } from './voice-library.service.js';
import { VoiceProviderManager } from './voice-provider-manager.service.js';
import { VoiceUsageService, type GenerationKind } from './voice-usage.service.js';

/** Characters of neighbouring text sent with each chunk so prosody flows across chunk boundaries. */
const CONTEXT_CHARS = 300;
/** `POST speech` returns audio inline (data URL): keep it short. */
const SPEECH_MAX_CHARS = 5000;

/** A resolved synthesis target: which provider and voice, with which settings. */
export interface SpeechTarget {
  provider: ProviderRow;
  voice: { id: string | null; providerVoiceId: string; name: string; language: string; row: VoiceRow | null };
  settings: VoiceSettings;
  rules: PronunciationRule[];
  language: string | undefined;
  profileId: string | null;
  agentId: string | null;
}

export interface Caller {
  organizationId: string;
  userId: string | null;
}

export interface SynthesisOutcome {
  audio: Buffer;
  contentType: string;
  characters: number;
  latencyMs: number;
  totalMs: number;
  retries: number;
  chunks: number;
  generationId: string | null;
  target: SpeechTarget;
  outputFormat: string;
  model: string;
}

/**
 * Speech for the whole platform: preview, text-to-speech (long text split into provider-sized chunks
 * with prosody context), low-latency streaming with cancellation and timeouts, and the web app's
 * `speech` call. Every request is metered (VoiceUsageService), whether it succeeds or not.
 */
export class VoiceSpeechService {
  private readonly logger = new Logger('VoiceSpeech');

  constructor(
    private readonly repo: VoiceSpeechRepository,
    private readonly manager: VoiceProviderManager,
    private readonly library: VoiceLibraryService,
    private readonly usage: VoiceUsageService,
    private readonly config: AppConfigService,
  ) {}

  /* ---------------------------------------------------------------- target */

  /** Voice from an agent, a profile or a voice id (library id or the provider's own id). */
  async resolve(organizationId: string, sel: { voiceId?: string; profileId?: string; agentId?: string; settings?: Partial<VoiceSettings>; language?: string }): Promise<SpeechTarget> {
    let profileId = sel.profileId ?? null;
    let viaAgent = false;
    const agentId = sel.agentId ?? null;
    if (agentId) {
      const agent = await this.repo.agentVoice(organizationId, agentId);
      if (!agent) throw voiceError(404, 'VOICE_AGENT_NOT_FOUND', 'Voice agent not found.');
      if (!profileId && !sel.voiceId) {
        if (!agent.voiceProfileId) throw voiceError(409, 'VOICE_AGENT_NO_VOICE', `${agent.name} has no voice yet. Choose one in the agent's voice settings.`);
        profileId = agent.voiceProfileId;
        viaAgent = true;
      }
    }

    const orgRules = await this.orgRules(organizationId);
    if (profileId) {
      const profile = await this.repo.profileWithVoice(organizationId, profileId, viaAgent);
      if (!profile) throw voiceError(404, 'VOICE_PROFILE_NOT_FOUND', 'Voice profile not found.');
      const { provider, clone, ...voice } = profile.voice;
      if (!profile.enabled || clone?.enabled === false) throw voiceError(409, 'VOICE_PROFILE_DISABLED', 'The organization owner switched this voice off. Choose another one.');
      return {
        provider,
        voice: { id: voice.id, providerVoiceId: voice.providerVoiceId, name: voice.name, language: profile.language || voice.language, row: voice },
        settings: { ...readSettings(profile.settings), ...(sel.settings ?? {}) },
        rules: [...readRules(profile.pronunciation), ...orgRules],
        language: sel.language ?? profile.language ?? voice.language,
        profileId: profile.id,
        agentId,
      };
    }

    if (!sel.voiceId) throw voiceError(400, 'VALIDATION_FAILED', 'Choose a voice (voiceId), a voice profile (profileId) or an agent (agentId).');
    try {
      const { provider, ...voice } = await this.library.findRow(organizationId, sel.voiceId);
      return {
        provider,
        voice: { id: voice.id, providerVoiceId: voice.providerVoiceId, name: voice.name, language: voice.language, row: voice },
        settings: { ...DEFAULT_VOICE_SETTINGS, ...(sel.settings ?? {}) },
        rules: orgRules,
        language: sel.language,
        profileId: null,
        agentId,
      };
    } catch (e) {
      if (!(e instanceof HttpException) || (e.getResponse() as { code?: string }).code !== 'VOICE_NOT_FOUND' || /^[0-9a-f-]{36}$/i.test(sel.voiceId)) throw e;
      // A provider voice id that is not in the library (yet): use the default provider.
      const provider = await this.manager.defaultRow(organizationId);
      return {
        provider,
        voice: { id: null, providerVoiceId: sel.voiceId, name: sel.voiceId, language: sel.language ?? 'en-US', row: null },
        settings: { ...DEFAULT_VOICE_SETTINGS, ...(sel.settings ?? {}) },
        rules: orgRules,
        language: sel.language,
        profileId: null,
        agentId,
      };
    }
  }

  private async orgRules(organizationId: string): Promise<PronunciationRule[]> {
    const s = await this.repo.organizationPronunciation(organizationId);
    return readRules(s?.pronunciation);
  }

  private requireLive(target: SpeechTarget) {
    const p = target.provider;
    if (!p.enabled) throw voiceError(409, 'VOICE_PROVIDER_DISABLED', `${p.name} is disabled. Enable it in Voice › Providers.`);
    if (!this.manager.isAvailable(p.key)) throw voiceError(501, 'VOICE_PROVIDER_UNAVAILABLE', `${p.name} is not available yet.`);
    if (!this.manager.hasCredentials(p)) throw voiceError(424, 'VOICE_PROVIDER_NOT_CONFIGURED', `Add a ${p.name} API key in Voice › Providers to generate speech.`);
    if (!p.capabilities.includes('tts')) throw voiceError(400, 'VOICE_PROVIDER_NO_TTS', `${p.name} does not support text-to-speech.`);
  }

  /** Normalized, pronunciation-adjusted text and its chunks. */
  private prepare(target: SpeechTarget, raw: string, maxChars: number) {
    const text = normalizeText(raw);
    if (!text) throw voiceError(400, 'VALIDATION_FAILED', 'Enter some text to speak.');
    if (text.length > maxChars) throw voiceError(413, 'VOICE_TEXT_TOO_LONG', `Text is limited to ${maxChars.toLocaleString('en-US')} characters per request.`, { limit: maxChars, length: text.length });
    const spoken = applyPronunciation(text, target.rules);
    const perRequest = this.manager.definition(target.provider.key)?.maxCharsPerRequest || 4500;
    return { text, chunks: chunkText(spoken, perRequest) };
  }

  private context(chunks: string[], i: number) {
    return {
      previousText: i > 0 ? chunks[i - 1]!.slice(-CONTEXT_CHARS) : undefined,
      nextText: i < chunks.length - 1 ? chunks[i + 1]!.slice(0, CONTEXT_CHARS) : undefined,
    };
  }

  /* --------------------------------------------------------- text-to-speech */

  /** Complete audio for `dto.text` (any length up to VOICE_TTS_MAX_CHARS). */
  async synthesize(caller: Caller, dto: SpeechDto, opts: { kind?: GenerationKind; signal?: AbortSignal; maxChars?: number } = {}): Promise<SynthesisOutcome> {
    const target = await this.resolve(caller.organizationId, dto);
    const outputFormat = dto.outputFormat ?? target.provider.outputFormat;
    const model = dto.model ?? target.provider.model;

    // For locally recorded/customized voices: return stored recorded audio for PREVIEW,
    // or fall back to a matching synced provider voice when synthesizing dynamic TTS replies.
    let activeProviderVoiceId = target.voice.providerVoiceId;
    if (activeProviderVoiceId.startsWith('gavox_') || activeProviderVoiceId.startsWith('el_clone_')) {
      if (opts.kind === 'PREVIEW') {
        const labels = (target.voice.row?.labels && typeof target.voice.row.labels === 'object' && !Array.isArray(target.voice.row.labels)
          ? target.voice.row.labels
          : {}) as Record<string, unknown>;
        const dataUrl = typeof labels.audioDataUrl === 'string' ? labels.audioDataUrl : null;
        if (dataUrl) {
          const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
          if (match) {
            const audio = Buffer.from(match[2]!, 'base64');
            return {
              audio,
              contentType: match[1]!,
              characters: dto.text.length,
              latencyMs: 0,
              totalMs: 0,
              retries: 0,
              chunks: 1,
              generationId: null,
              target,
              outputFormat,
              model,
            };
          }
        }
      }
      const fallback = await this.library.list(caller.organizationId, null, { page: 1, pageSize: 30 } as never).catch(() => null);
      const syncedVoices = (fallback?.items ?? []).filter((v) => !v.providerVoiceId.startsWith('gavox_') && !v.providerVoiceId.startsWith('el_clone_'));
      const preferredGender = target.voice.row?.gender;
      const syncedVoice = syncedVoices.find((v) => preferredGender && v.gender.toUpperCase() === preferredGender) ?? syncedVoices[0];
      if (syncedVoice) activeProviderVoiceId = syncedVoice.providerVoiceId;
    }

    this.requireLive(target);
    if (opts.kind !== 'PREVIEW') await this.usage.assertCredits(caller.organizationId);
    const { text, chunks } = this.prepare(target, dto.text, opts.maxChars ?? this.config.get('VOICE_TTS_MAX_CHARS'));
    const row = target.provider;
    const started = Date.now();
    const parts: Buffer[] = [];
    let latencyMs = 0;
    let retries = 0;
    let requestId: string | null = null;
    let contentType = contentTypeOf(outputFormat);
    try {
      for (let i = 0; i < chunks.length; i++) {
        const res = await this.manager.execute(
          row,
          'tts',
          (p) => p.textToSpeech({ text: chunks[i]!, providerVoiceId: activeProviderVoiceId, settings: target.settings, language: target.language, model, outputFormat, signal: opts.signal, ...this.context(chunks, i) }),
          { signal: opts.signal },
        );
        if (i === 0) latencyMs = res.value.latencyMs;
        retries += res.retries;
        requestId ??= res.value.requestId;
        contentType = res.value.contentType;
        parts.push(res.value.audio);
      }
    } catch (e) {
      const err = asVoiceProviderError(e);
      await this.record(caller, target, opts.kind ?? 'TTS', { status: err.code === 'CANCELLED' ? 'CANCELLED' : 'FAILED', errorCode: err.code, model, outputFormat, contentType, characters: 0, sizeBytes: 0, latencyMs, totalMs: Date.now() - started, retries, text });
      throw toVoiceHttpException(err);
    }
    // MP3 (and raw PCM / µ-law) frames concatenate into one valid stream.
    const audio = parts.length === 1 ? parts[0]! : Buffer.concat(parts);
    const totalMs = Date.now() - started;
    const generation = await this.record(caller, target, opts.kind ?? 'TTS', {
      status: 'SUCCEEDED', model, outputFormat, contentType, characters: text.length, sizeBytes: audio.length, latencyMs, totalMs, retries, text, providerRequestId: requestId, audio,
    });
    return { audio, contentType, characters: text.length, latencyMs, totalMs, retries, chunks: chunks.length, generationId: generation?.id ?? null, target, outputFormat, model };
  }

  /* -------------------------------------------------------------- streaming */

  /**
   * Streams audio to `sink` as the provider produces it. Long text streams chunk after chunk. Each
   * provider request is retried until its first byte; after that a failure ends the stream (the
   * status is reported in the X-Voice-Status trailer). The client disconnecting cancels the
   * provider request; no audio for VOICE_STREAM_IDLE_TIMEOUT_MS ends the stream as timed out.
   */
  async stream(caller: Caller, dto: SpeechDto, sink: AudioSink, opts: { kind?: GenerationKind } = {}): Promise<void> {
    const target = await this.resolve(caller.organizationId, dto);
    this.requireLive(target);
    if (opts.kind !== 'PREVIEW') await this.usage.assertCredits(caller.organizationId);
    if (!target.provider.capabilities.includes('streaming')) throw voiceError(400, 'VOICE_PROVIDER_NO_STREAMING', `${target.provider.name} does not support streaming.`);
    const { text, chunks } = this.prepare(target, dto.text, this.config.get('VOICE_TTS_MAX_CHARS'));
    const row = target.provider;
    const outputFormat = dto.outputFormat ?? row.outputFormat;
    const model = dto.model ?? row.streamingModel;
    const idleMs = this.config.get('VOICE_STREAM_IDLE_TIMEOUT_MS');
    const started = Date.now();
    const controller = new AbortController();
    const onClientGone = () => controller.abort();
    sink.signal.addEventListener('abort', onClientGone, { once: true });

    let firstByteMs = 0;
    let bytes = 0;
    let retries = 0;
    let requestId: string | null = null;
    let contentType = contentTypeOf(outputFormat);
    let timedOut = false;
    let failure: VoiceProviderError | null = null;
    this.logger.log(`stream start ${keyFromDb(row.key)} org=${caller.organizationId} voice=${target.voice.providerVoiceId} chars=${text.length} chunks=${chunks.length}`);

    try {
      for (let i = 0; i < chunks.length; i++) {
        const res = await this.manager.execute(
          row,
          'stream',
          (p) => p.streamSpeech({ text: chunks[i]!, providerVoiceId: target.voice.providerVoiceId, settings: target.settings, language: target.language, model, outputFormat, signal: controller.signal, ...this.context(chunks, i) }),
          { signal: controller.signal },
        );
        retries += res.retries;
        requestId ??= res.value.requestId;
        contentType = res.value.contentType;
        if (!sink.started) {
          sink.start(contentType, {
            'X-Voice-Provider': keyFromDb(row.key),
            'X-Voice-Id': target.voice.providerVoiceId,
            'X-Voice-Characters': String(text.length),
            ...(requestId ? { 'X-Voice-Request-Id': requestId } : {}),
          });
        }
        const reader = res.value.stream.getReader();
        try {
          for (;;) {
            let idle: NodeJS.Timeout | undefined;
            const next = await Promise.race([
              reader.read(),
              new Promise<'idle'>((resolve) => {
                idle = setTimeout(() => resolve('idle'), idleMs);
              }),
            ]).finally(() => clearTimeout(idle));
            if (next === 'idle') {
              timedOut = true;
              controller.abort();
              throw new VoiceProviderError('TIMEOUT', `No audio from ${row.name} for ${idleMs} ms.`, 504);
            }
            if (next.done) break;
            if (!firstByteMs) firstByteMs = Date.now() - started;
            bytes += next.value.byteLength;
            await sink.write(next.value);
            if (controller.signal.aborted) throw new VoiceProviderError('CANCELLED', 'The client cancelled the stream.', 499);
          }
        } finally {
          reader.cancel().catch(() => undefined);
          reader.releaseLock();
        }
      }
    } catch (e) {
      failure = controller.signal.aborted && !timedOut ? new VoiceProviderError('CANCELLED', 'The client cancelled the stream.', 499) : asVoiceProviderError(e);
    } finally {
      sink.signal.removeEventListener('abort', onClientGone);
    }

    const totalMs = Date.now() - started;
    const status = !failure ? 'SUCCEEDED' : failure.code === 'CANCELLED' ? 'CANCELLED' : 'FAILED';
    this.logger.log(`stream end ${keyFromDb(row.key)} org=${caller.organizationId} ${status.toLowerCase()}${failure ? ` ${failure.code}` : ''} bytes=${bytes} first-byte=${firstByteMs}ms total=${totalMs}ms`);
    await this.record(caller, target, opts.kind ?? 'STREAM', {
      status, errorCode: failure?.code ?? null, model, outputFormat, contentType,
      // Characters are billed once the provider started producing audio.
      characters: bytes > 0 && status !== 'FAILED' ? text.length : 0,
      sizeBytes: bytes, latencyMs: firstByteMs, totalMs, retries, text, streamed: true, providerRequestId: requestId,
    });

    if (!failure) return sink.end({ 'X-Voice-Bytes': String(bytes), 'X-Voice-Status': 'complete' });
    if (!sink.started) {
      // Nothing sent yet: a normal error response. A cancelled client gets nothing.
      if (failure.code === 'CANCELLED') return sink.destroy();
      throw toVoiceHttpException(failure);
    }
    // Mid-stream failure: the status line is gone, so end the body and flag it in the trailer.
    if (failure.code === 'CANCELLED') return sink.destroy();
    sink.end({ 'X-Voice-Bytes': String(bytes), 'X-Voice-Status': `error:${failure.code}` });
  }

  /* ---------------------------------------------------------------- preview */

  /** A short sample: the provider's hosted preview when no text is given (free), else synthesized. */
  async preview(caller: Caller, dto: PreviewDto, signal?: AbortSignal): Promise<SynthesisOutcome> {
    const target = await this.resolve(caller.organizationId, dto);
    this.requireLive(target);
    const custom = !!dto.text || !!dto.profileId || !!dto.agentId || !!dto.settings;
    if (custom) return this.synthesize(caller, { ...dto, text: dto.text || this.sampleText(target) }, { kind: 'PREVIEW', signal, maxChars: 500 });

    const row = target.provider;
    const started = Date.now();
    try {
      const res = await this.manager.execute(row, 'preview', (p) => p.previewVoice(target.voice.providerVoiceId, undefined, signal), { signal });
      const r = res.value;
      const generation = await this.record(caller, target, 'PREVIEW', {
        status: 'SUCCEEDED', model: r.characters ? row.streamingModel : 'hosted-preview', outputFormat: 'mp3_44100_128', contentType: r.contentType,
        characters: r.characters, sizeBytes: r.audio.length, latencyMs: r.latencyMs, totalMs: Date.now() - started, retries: res.retries, text: '',
      });
      return { audio: r.audio, contentType: r.contentType, characters: r.characters, latencyMs: r.latencyMs, totalMs: Date.now() - started, retries: res.retries, chunks: 1, generationId: generation?.id ?? null, target, outputFormat: 'mp3_44100_128', model: row.streamingModel };
    } catch (e) {
      const err = asVoiceProviderError(e);
      await this.record(caller, target, 'PREVIEW', { status: err.code === 'CANCELLED' ? 'CANCELLED' : 'FAILED', errorCode: err.code, model: row.streamingModel, outputFormat: row.outputFormat, contentType: 'audio/mpeg', characters: 0, sizeBytes: 0, latencyMs: 0, totalMs: Date.now() - started, retries: 0, text: '' });
      throw toVoiceHttpException(err);
    }
  }

  /** Streaming preview: the given text, else the target voice's sample text, streamed as PREVIEW. */
  async previewStream(caller: Caller, dto: PreviewDto, sink: AudioSink): Promise<void> {
    const target = await this.resolve(caller.organizationId, dto);
    await this.stream(caller, { ...dto, text: dto.text || this.sampleText(target) }, sink, { kind: 'PREVIEW' });
  }

  sampleText(target: SpeechTarget) {
    return target.voice.row?.previewText || `Hi, I'm ${target.voice.name}. This is how I sound.`;
  }

  /* ---------------------------------------------------- web app `speech` */

  /**
   * `POST voice/speech` (SpeechResult). Live providers return the audio inline as a data URL; without
   * a live provider the result is `simulated` and the browser speaks the text itself.
   */
  async speech(caller: Caller, dto: SpeechDto, signal?: AbortSignal, { browserPreview = false } = {}) {
    const target = await this.resolve(caller.organizationId, dto);
    const providerKey = keyFromDb(target.provider.key);
    const ref = target.voice.row ? voiceRef(target.voice.row, providerKey) : { id: target.voice.providerVoiceId, name: target.voice.name, gender: 'neutral' as const, language: target.voice.language, accent: '', providerKey };
    const browserElevenLabs = browserPreview && providerKey === 'elevenlabs';
    const silentMock = browserElevenLabs && this.config.get('ELEVENLABS_MOCK');
    if (!this.manager.isLive(target.provider) || silentMock) {
      const reason = silentMock ? 'ElevenLabs is simulated locally' : !target.provider.enabled
        ? `${target.provider.name} is disabled`
        : !this.manager.hasCredentials(target.provider)
          ? `${target.provider.name} runs in demo mode (no API key)`
          : `${target.provider.name} is not connected (check the API key)`;
      const text = normalizeText(dto.text).slice(0, SPEECH_MAX_CHARS);
      return { mode: 'simulated' as const, audioUrl: null, contentType: null, durationSec: null, text, voice: ref, settings: target.settings, language: target.language ?? target.voice.language, characters: text.length, latencyMs: 0, providerKey, generationId: null, note: `${reason}: playing a browser preview instead.` };
    }
    // Raw PCM and telephony formats configured for calls cannot be decoded by HTMLAudioElement.
    const request = browserElevenLabs && !dto.outputFormat ? { ...dto, outputFormat: 'mp3_44100_128' } : dto;
    const r = await this.synthesize(caller, request, { kind: 'TTS', signal, maxChars: SPEECH_MAX_CHARS });
    return {
      mode: 'provider' as const,
      audioUrl: `data:${r.contentType};base64,${r.audio.toString('base64')}`,
      contentType: r.contentType,
      durationSec: estimateDurationSec(r.audio.length, r.outputFormat) || null,
      text: normalizeText(dto.text),
      voice: ref,
      settings: r.target.settings,
      language: r.target.language ?? r.target.voice.language,
      characters: r.characters,
      latencyMs: r.latencyMs,
      providerKey,
      generationId: r.generationId,
      note: null,
    };
  }

  /**
   * `POST voice/generate`: text to speech as `{ audioUrl, duration, voiceId }` (audio inline as a data
   * URL). Without a live provider `audioUrl` is null and `mode` is `simulated`.
   */
  async generate(caller: Caller, dto: SpeechDto, signal?: AbortSignal) {
    const r = await this.speech(caller, dto, signal);
    return {
      audioUrl: r.audioUrl,
      /** Seconds (estimated from size and format); null when simulated */
      duration: r.durationSec,
      voiceId: r.voice.id,
      voiceName: r.voice.name,
      providerKey: r.providerKey,
      language: r.language,
      contentType: r.contentType,
      characters: r.characters,
      latencyMs: r.latencyMs,
      mode: r.mode,
      generationId: r.generationId,
      note: r.note,
    };
  }

  /* ---------------------------------------------------------------- metering */

  private record(
    caller: Caller,
    target: SpeechTarget,
    kind: GenerationKind,
    m: {
      status: 'SUCCEEDED' | 'FAILED' | 'CANCELLED'; errorCode?: string | null; model: string; outputFormat: string; contentType: string; characters: number; sizeBytes: number;
      latencyMs: number; totalMs: number; retries: number; text: string; streamed?: boolean; providerRequestId?: string | null; audio?: Buffer;
    },
  ) {
    return this.usage.record({
      organizationId: caller.organizationId,
      userId: caller.userId,
      agentId: target.agentId,
      profileId: target.profileId,
      provider: target.provider,
      voice: { id: target.voice.id, providerVoiceId: target.voice.providerVoiceId, name: target.voice.name },
      kind,
      ...m,
    });
  }
}
