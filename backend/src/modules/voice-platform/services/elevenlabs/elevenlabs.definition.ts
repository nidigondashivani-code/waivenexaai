import type { ProviderDefinition } from '#modules/voice-platform/models/interfaces/voice-provider.interface.js';

/** ElevenLabs catalog entry, defaults and list prices (https://elevenlabs.io/docs/api-reference). */
export const ELEVENLABS_DEFINITION: ProviderDefinition = {
  key: 'elevenlabs',
  name: 'ElevenLabs',
  description: 'Expressive multilingual text-to-speech, instant voice cloning, streaming and speech-to-text.',
  capabilities: ['tts', 'streaming', 'stt', 'cloning', 'voice_library', 'voice_changer', 'ssml_breaks'],
  available: true,
  docsUrl: 'https://elevenlabs.io/docs/api-reference',
  defaultBaseUrl: 'https://api.elevenlabs.io',
  // api.elevenlabs.io, regional (api.us.elevenlabs.io) and data-residency hosts.
  allowedHosts: /^api(\.[a-z0-9-]+){0,2}\.elevenlabs\.io$/,
  defaultModel: 'eleven_multilingual_v2',
  defaultStreamingModel: 'eleven_flash_v2_5',
  defaultSttModel: 'scribe_v1',
  defaultOutputFormat: 'mp3_44100_128',
  outputFormats: ['mp3_22050_32', 'mp3_44100_64', 'mp3_44100_96', 'mp3_44100_128', 'mp3_44100_192', 'pcm_16000', 'pcm_22050', 'pcm_24000', 'pcm_44100', 'ulaw_8000', 'opus_48000_64'],
  costPer1kChars: 0.18,
  costPerSttMinute: 0.006,
  models: [
    { id: 'eleven_multilingual_v2', name: 'Multilingual v2', description: 'Highest quality, 29 languages.' },
    { id: 'eleven_flash_v2_5', name: 'Flash v2.5', description: 'Ultra-low latency (~75 ms), 32 languages.' },
    { id: 'eleven_turbo_v2_5', name: 'Turbo v2.5', description: 'Balanced quality and latency.' },
    { id: 'eleven_v3', name: 'Eleven v3', description: 'Most expressive, emotional delivery.' },
  ],
  // Multilingual v2 accepts 10,000 characters per request; chunking at 4,500 keeps latency low on every model.
  maxCharsPerRequest: 4500,
  apiKeyHint: 'sk_',
  envKey: 'ELEVENLABS_API_KEY',
};
