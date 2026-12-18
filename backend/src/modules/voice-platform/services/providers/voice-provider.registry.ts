import { Inject, Injectable, Optional } from '@nestjs/common';
import { VoiceProviderError } from '../exceptions/voice-provider.error.js';
import { elevenLabsFactory } from '../elevenlabs/elevenlabs.provider.js';
import type { ProviderConfig, ProviderDefinition, VoiceProvider, VoiceProviderFactory, VoiceProviderKey } from '#modules/voice-platform/models/interfaces/voice-provider.interface.js';
import { UPCOMING_PROVIDERS } from './provider-catalog.js';

/**
 * DI token for the adapters the platform can use. To add a provider, implement VoiceProvider, export
 * a VoiceProviderFactory and add it to BUILT_IN_PROVIDERS (or provide this token from another module).
 * Nothing else in the Voice Platform changes.
 */
export const VOICE_PROVIDER_FACTORIES = Symbol('VOICE_PROVIDER_FACTORIES');

export const BUILT_IN_PROVIDERS: readonly VoiceProviderFactory[] = [elevenLabsFactory];

/** Provider key → adapter factory, plus the catalog of every known provider. */
@Injectable()
export class VoiceProviderRegistry {
  private readonly factories = new Map<VoiceProviderKey, VoiceProviderFactory>();

  constructor(@Optional() @Inject(VOICE_PROVIDER_FACTORIES) factories?: readonly VoiceProviderFactory[]) {
    for (const f of factories ?? BUILT_IN_PROVIDERS) this.register(f);
  }

  register(factory: VoiceProviderFactory) {
    this.factories.set(factory.definition.key, factory);
  }

  has(key: string): key is VoiceProviderKey {
    return this.factories.has(key as VoiceProviderKey);
  }

  /** Every known provider: registered adapters first, then upcoming ones. */
  catalog(): ProviderDefinition[] {
    const registered = [...this.factories.values()].map((f) => ({ ...f.definition, available: true }));
    const keys = new Set(registered.map((d) => d.key));
    return [...registered, ...UPCOMING_PROVIDERS.filter((d) => !keys.has(d.key))];
  }

  definition(key: string): ProviderDefinition | null {
    return this.catalog().find((d) => d.key === key) ?? null;
  }

  /** A ready-to-use adapter for `key`, initialized with `config`. */
  async create(key: VoiceProviderKey, config: ProviderConfig): Promise<VoiceProvider> {
    const factory = this.factories.get(key);
    if (!factory) {
      throw new VoiceProviderError('UNSUPPORTED', `The ${this.definition(key)?.name ?? key} voice provider is not available yet.`, 501);
    }
    const provider = factory.create();
    await provider.initialize(config);
    return provider;
  }
}
