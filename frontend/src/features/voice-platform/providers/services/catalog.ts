/**
 * Every voice provider the platform knows about. Adding a provider = an adapter in
 * `providers/<key>/`, one line in `registry.ts`, and `available: true` here. Nothing else changes.
 */
import type { ProviderCapability, VoiceProviderKey } from "@/features/voice-platform/shared/models/types";

export interface ProviderDefinition {
  key: VoiceProviderKey;
  name: string;
  description: string;
  capabilities: ProviderCapability[];
  available: boolean;
  docsUrl: string;
  defaultBaseUrl: string;
  defaultModel: string;
  defaultStreamingModel: string;
  defaultSttModel: string;
  defaultOutputFormat: string;
  /** List price used for cost analytics until the provider reports actual spend (USD). */
  costPer1kChars: number;
  costPerSttMinute: number;
  models: { id: string; name: string; description: string }[];
  /** Prefix of a valid API key, used for a light format check. */
  apiKeyHint: string;
}

export const PROVIDER_DEFINITIONS: readonly ProviderDefinition[] = [
  {
    key: "elevenlabs",
    name: "ElevenLabs",
    description: "Expressive multilingual text-to-speech, instant voice cloning, streaming and speech-to-text.",
    capabilities: ["tts", "streaming", "stt", "cloning", "voice_library", "voice_changer", "ssml_breaks"],
    available: true,
    docsUrl: "https://elevenlabs.io/docs/api-reference",
    defaultBaseUrl: "https://api.elevenlabs.io",
    defaultModel: "eleven_multilingual_v2",
    defaultStreamingModel: "eleven_flash_v2_5",
    defaultSttModel: "scribe_v1",
    defaultOutputFormat: "mp3_44100_128",
    costPer1kChars: 0.18,
    costPerSttMinute: 0.006,
    apiKeyHint: "sk_",
    models: [
      { id: "eleven_multilingual_v2", name: "Multilingual v2", description: "Highest quality, 29 languages." },
      { id: "eleven_flash_v2_5", name: "Flash v2.5", description: "Ultra-low latency (~75 ms), 32 languages." },
      { id: "eleven_turbo_v2_5", name: "Turbo v2.5", description: "Balanced quality and latency." },
      { id: "eleven_v3", name: "Eleven v3", description: "Most expressive, emotional delivery." },
    ],
  },
  future("azure", "Azure AI Speech", "Neural voices in 140+ languages with SSML and custom neural voice.", ["tts", "streaming", "stt", "ssml_breaks"], "https://learn.microsoft.com/azure/ai-services/speech-service/"),
  future("google", "Google Cloud Speech", "WaveNet, Neural2 and Chirp voices; Chirp speech-to-text.", ["tts", "stt", "ssml_breaks"], "https://cloud.google.com/text-to-speech/docs"),
  future("polly", "Amazon Polly", "Neural and generative voices with SSML and lexicons.", ["tts", "streaming", "ssml_breaks"], "https://docs.aws.amazon.com/polly/"),
  future("openai", "OpenAI Voice", "Realtime speech-to-speech and TTS voices.", ["tts", "streaming", "stt"], "https://platform.openai.com/docs/guides/text-to-speech"),
  future("cartesia", "Cartesia", "Sonic: real-time, low-latency streaming voices and cloning.", ["tts", "streaming", "cloning"], "https://docs.cartesia.ai/"),
  future("deepgram", "Deepgram", "Fast speech-to-text and Aura text-to-speech.", ["stt", "tts", "streaming"], "https://developers.deepgram.com/"),
  future("waivenexa", "WaiveNexa Voice Engine", "WaiveNexa's own on-premise voice engine for regulated workloads.", ["tts", "streaming", "stt", "cloning", "voice_changer"], "https://docs.waivenexa.ai/voice-engine"),
];

function future(key: VoiceProviderKey, name: string, description: string, capabilities: ProviderCapability[], docsUrl: string): ProviderDefinition {
  return {
    key,
    name,
    description,
    capabilities,
    available: false,
    docsUrl,
    defaultBaseUrl: "",
    defaultModel: "",
    defaultStreamingModel: "",
    defaultSttModel: "",
    defaultOutputFormat: "mp3",
    costPer1kChars: 0,
    costPerSttMinute: 0,
    models: [],
    apiKeyHint: "",
  };
}

export const getProviderDefinition = (key: string) => PROVIDER_DEFINITIONS.find((p) => p.key === key);
