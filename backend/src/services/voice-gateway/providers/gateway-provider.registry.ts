/**
 * Gateway adapter registry: provider key → adapter factory. To add a provider to the gateway,
 * implement GatewayVoiceProvider in this folder and register it below.
 */
import { ELEVENLABS_DEFINITION } from '#app/services/voice/elevenlabs/elevenlabs.definition.js';
import { VoiceProviderError } from '#app/services/voice/exceptions/voice-provider.error.js';
import { UPCOMING_PROVIDERS } from '#app/services/voice/providers/provider-catalog.js';
import type { VoiceProviderKey } from '#app/interfaces/voice/voice-provider.interface.js';
import type { GatewayProviderConfig, GatewayVoiceProvider } from '#app/interfaces/voice-gateway/gateway-provider.interface.js';
import { ElevenLabsGatewayAdapter } from './elevenlabs-gateway.adapter.js';

const FACTORIES = new Map<VoiceProviderKey, () => GatewayVoiceProvider>([['elevenlabs', () => new ElevenLabsGatewayAdapter()]]);
const DEFINITIONS = [ELEVENLABS_DEFINITION, ...UPCOMING_PROVIDERS];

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
