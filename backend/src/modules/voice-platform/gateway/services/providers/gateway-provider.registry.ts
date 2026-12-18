/**
 * Gateway adapter registry: provider key → adapter factory. To add a provider to the gateway,
 * implement GatewayVoiceProvider in this folder and register it below.
 */
import { Injectable } from '@nestjs/common';
import { ELEVENLABS_DEFINITION } from '#modules/voice-platform/services/elevenlabs/elevenlabs.definition.js';
import { VoiceProviderError } from '#modules/voice-platform/services/exceptions/voice-provider.error.js';
import { UPCOMING_PROVIDERS } from '#modules/voice-platform/services/providers/provider-catalog.js';
import type { VoiceProviderKey } from '#modules/voice-platform/models/interfaces/voice-provider.interface.js';
import type { GatewayProviderConfig, GatewayVoiceProvider } from '#modules/voice-platform/gateway/models/interfaces/gateway-provider.interface.js';
import { ElevenLabsGatewayAdapter } from './elevenlabs-gateway.adapter.js';

const FACTORIES = new Map<VoiceProviderKey, () => GatewayVoiceProvider>([['elevenlabs', () => new ElevenLabsGatewayAdapter()]]);
const DEFINITIONS = [ELEVENLABS_DEFINITION, ...UPCOMING_PROVIDERS];

@Injectable()
export class GatewayProviderRegistry {
  has(key: string): key is VoiceProviderKey {
    return FACTORIES.has(key as VoiceProviderKey);
  }

  /** Display name of a known provider (registered or upcoming), else the key itself. */
  displayName(key: string): string {
    return DEFINITIONS.find((d) => d.key === key)?.name ?? key;
  }

  /** A ready-to-use adapter for `key`, initialized with `config`. */
  async create(key: VoiceProviderKey, config: GatewayProviderConfig): Promise<GatewayVoiceProvider> {
    const factory = FACTORIES.get(key);
    if (!factory) throw new VoiceProviderError('UNSUPPORTED', `The ${key} voice provider is not available yet.`, 501);
    const provider = factory();
    await provider.initialize(config);
    return provider;
  }
}
