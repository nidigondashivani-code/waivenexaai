/**
 * Every voice provider the platform knows about. Providers with a registered adapter are `available`;
 * the rest are listed as "coming soon". A future provider's entry is replaced by its adapter's own
 * definition when the adapter is registered (voice-provider.registry.ts).
 */
import type { ProviderCapability, ProviderDefinition, VoiceProviderKey } from '#modules/voice-platform/models/interfaces/voice-provider.interface.js';

function upcoming(key: VoiceProviderKey, name: string, description: string, capabilities: ProviderCapability[], docsUrl: string): ProviderDefinition {
  return {
    key,
    name,
    description,
    capabilities,
    available: false,
    docsUrl,
    defaultBaseUrl: '',
    allowedHosts: null,
    defaultModel: '',
    defaultStreamingModel: '',
    defaultSttModel: '',
    defaultOutputFormat: 'mp3_44100_128',
    outputFormats: [],
    costPer1kChars: 0,
    costPerSttMinute: 0,
    models: [],
    maxCharsPerRequest: 0,
    apiKeyHint: '',
    envKey: null,
  };
}

export const UPCOMING_PROVIDERS: readonly ProviderDefinition[] = [
  upcoming('azure', 'Azure AI Speech', 'Neural voices in 140+ languages with SSML and custom neural voice.', ['tts', 'streaming', 'stt', 'ssml_breaks'], 'https://learn.microsoft.com/azure/ai-services/speech-service/'),
  upcoming('google', 'Google Cloud Speech', 'WaveNet, Neural2 and Chirp voices; Chirp speech-to-text.', ['tts', 'stt', 'ssml_breaks'], 'https://cloud.google.com/text-to-speech/docs'),
  upcoming('polly', 'Amazon Polly', 'Neural and generative voices with SSML and lexicons.', ['tts', 'streaming', 'ssml_breaks'], 'https://docs.aws.amazon.com/polly/'),
  upcoming('openai', 'OpenAI Voice', 'Realtime speech-to-speech and TTS voices.', ['tts', 'streaming', 'stt'], 'https://platform.openai.com/docs/guides/text-to-speech'),
  upcoming('cartesia', 'Cartesia', 'Sonic: real-time, low-latency streaming voices and cloning.', ['tts', 'streaming', 'cloning'], 'https://docs.cartesia.ai/'),
  upcoming('deepgram', 'Deepgram', 'Fast speech-to-text and Aura text-to-speech.', ['stt', 'tts', 'streaming'], 'https://developers.deepgram.com/'),
  upcoming('waivenexa', 'WaiveNexa Voice Engine', "WaiveNexa's own voice engine for regulated workloads.", ['tts', 'streaming', 'stt', 'cloning', 'voice_changer'], 'https://docs.waivenexa.ai/voice-engine'),
];
