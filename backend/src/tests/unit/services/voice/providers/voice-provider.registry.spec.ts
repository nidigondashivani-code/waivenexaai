import { describe, expect, it } from '@jest/globals';
import { VoiceProviderError } from '#app/services/voice/exceptions/voice-provider.error.js';
import type { ProviderConfig, ProviderDefinition, VoiceProvider, VoiceProviderFactory } from '#app/interfaces/voice/voice-provider.interface.js';
import { VoiceProviderRegistry } from '#app/services/voice/providers/voice-provider.registry.js';

/**
 * Future compatibility: a new vendor is added by implementing VoiceProvider and registering its
 * factory. This stand-in "Cartesia" adapter needs nothing else from the platform.
 */
class FakeCartesia implements VoiceProvider {
  readonly key = 'cartesia' as const;
  readonly name = 'Cartesia';
  readonly capabilities = new Set(['tts', 'streaming'] as const);
  config: ProviderConfig | null = null;
  async initialize(config: ProviderConfig) {
    if (!config.apiKey) throw new VoiceProviderError('MISSING_CREDENTIALS', 'key', 424);
    this.config = config;
  }
  async validateApiKey() { return { valid: true, message: 'ok', restricted: false }; }
  async testConnection() { return { ok: true, message: 'ok', latencyMs: 1, account: null }; }
  async healthCheck() { return { status: 'healthy' as const, message: 'ok', latencyMs: 1, quota: null }; }
  providerStatus() { return { key: this.key, name: this.name, initialized: !!this.config, hasCredentials: !!this.config?.apiKey, baseUrl: null, capabilities: [...this.capabilities] }; }
  async listVoices() { return { voices: [], nextCursor: null }; }
  async getVoice(): Promise<never> { throw new VoiceProviderError('VOICE_NOT_FOUND', 'none', 404); }
  async textToSpeech(r: { text: string }) { return { audio: Buffer.from(r.text), contentType: 'audio/mpeg', characters: r.text.length, latencyMs: 1, requestId: null }; }
  async streamSpeech() { return { stream: new ReadableStream<Uint8Array>(), contentType: 'audio/mpeg', latencyMs: 1, requestId: null }; }
  async previewVoice() { return this.textToSpeech({ text: 'hi' }); }
  async createVoiceClone(): Promise<never> { throw new VoiceProviderError('UNSUPPORTED', 'no', 501); }
  async updateVoiceClone() {}
  async deleteVoiceClone() {}
}

const cartesiaDefinition: ProviderDefinition = {
  key: 'cartesia', name: 'Cartesia', description: 'Sonic', capabilities: ['tts', 'streaming'], available: true, docsUrl: 'https://docs.cartesia.ai/',
  defaultBaseUrl: 'https://api.cartesia.ai', allowedHosts: /^api\.cartesia\.ai$/, defaultModel: 'sonic-2', defaultStreamingModel: 'sonic-2', defaultSttModel: '',
  defaultOutputFormat: 'mp3_44100_128', outputFormats: ['mp3_44100_128'], costPer1kChars: 0.05, costPerSttMinute: 0, models: [{ id: 'sonic-2', name: 'Sonic 2', description: '' }],
  maxCharsPerRequest: 2000, apiKeyHint: '', envKey: null,
};
const cartesia: VoiceProviderFactory = { definition: cartesiaDefinition, create: () => new FakeCartesia() };

describe('VoiceProviderRegistry', () => {
  it('registers ElevenLabs by default and lists upcoming providers as unavailable', () => {
    const registry = new VoiceProviderRegistry();
    expect(registry.has('elevenlabs')).toBe(true);
    const catalog = registry.catalog();
    expect(catalog[0]).toMatchObject({ key: 'elevenlabs', available: true });
    expect(catalog.filter((d) => !d.available).map((d) => d.key)).toEqual(['azure', 'google', 'polly', 'openai', 'cartesia', 'deepgram', 'waivenexa']);
  });

  it('refuses providers without an adapter', async () => {
    await expect(new VoiceProviderRegistry().create('azure', { apiKey: 'k' })).rejects.toMatchObject({ code: 'UNSUPPORTED', status: 501 });
  });

  it('adds a provider by implementing VoiceProvider only: it replaces the upcoming catalog entry and is created initialized', async () => {
    const registry = new VoiceProviderRegistry();
    registry.register(cartesia);
    expect(registry.definition('cartesia')).toMatchObject({ available: true, defaultModel: 'sonic-2' });
    expect(registry.catalog().filter((d) => d.key === 'cartesia')).toHaveLength(1);
    const p = await registry.create('cartesia', { apiKey: 'k' });
    expect(p.providerStatus()).toMatchObject({ initialized: true, hasCredentials: true });
    expect((await p.textToSpeech({ text: 'hello', providerVoiceId: 'v' })).characters).toBe(5);
    await expect(registry.create('cartesia', { apiKey: null })).rejects.toMatchObject({ code: 'MISSING_CREDENTIALS' });
  });

  it('accepts the factory list through dependency injection', () => {
    const registry = new VoiceProviderRegistry([cartesia]);
    expect(registry.has('cartesia')).toBe(true);
    expect(registry.has('elevenlabs')).toBe(false);
  });
});
