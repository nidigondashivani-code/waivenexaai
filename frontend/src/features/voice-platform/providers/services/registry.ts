/**
 * Provider registry: provider key → adapter factory. The rest of the platform asks the registry
 * for a VoiceProvider and never imports an adapter directly.
 *
 * To add a provider: implement VoiceProvider in `providers/<key>/adapter.ts`, register it below and
 * set `available: true` in catalog.ts.
 */
import type { VoiceProviderKey } from "@/features/voice-platform/shared/models/types";
import { VoiceProviderError } from "./core/errors";
import type { ProviderConfig, VoiceProvider, VoiceProviderFactory } from "./core/types";
import { ElevenLabsProvider } from "./elevenlabs/adapter";

const factories = new Map<VoiceProviderKey, VoiceProviderFactory>([["elevenlabs", () => new ElevenLabsProvider()]]);

export function registerVoiceProvider(key: VoiceProviderKey, factory: VoiceProviderFactory) {
  factories.set(key, factory);
}

export const hasVoiceProvider = (key: string): key is VoiceProviderKey => factories.has(key as VoiceProviderKey);
export const registeredProviderKeys = () => [...factories.keys()];

/** A ready-to-use adapter for `key`, initialized with `config`. */
export async function createVoiceProvider(key: VoiceProviderKey, config: ProviderConfig): Promise<VoiceProvider> {
  const factory = factories.get(key);
  if (!factory) throw new VoiceProviderError("UNSUPPORTED", `The ${key} voice provider is not available yet.`, 501);
  const provider = factory();
  await provider.initialize(config);
  return provider;
}
