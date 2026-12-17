/** Provider configuration options shared by the providers screen and the mock API (plain data). */

/** Audio output formats the gateway accepts (ElevenLabs naming: codec_sampleRate_bitrate). */
export const OUTPUT_FORMATS: { value: string; label: string }[] = [
  { value: "mp3_44100_128", label: "MP3 · 44.1 kHz · 128 kbps" },
  { value: "mp3_44100_192", label: "MP3 · 44.1 kHz · 192 kbps" },
  { value: "mp3_22050_32", label: "MP3 · 22.05 kHz · 32 kbps (smallest)" },
  { value: "pcm_16000", label: "PCM · 16 kHz" },
  { value: "pcm_22050", label: "PCM · 22.05 kHz" },
  { value: "pcm_24000", label: "PCM · 24 kHz" },
  { value: "pcm_44100", label: "PCM · 44.1 kHz" },
  { value: "ulaw_8000", label: "μ-law · 8 kHz (telephony)" },
];

/** Speech-to-text models per provider (the catalog lists synthesis models only). */
export const STT_MODELS: Record<string, { id: string; name: string }[]> = {
  elevenlabs: [
    { id: "scribe_v1", name: "Scribe v1" },
    { id: "scribe_v1_experimental", name: "Scribe v1 (experimental)" },
  ],
};

/** Methods every provider adapter implements (shown on the providers screen). */
export const PROVIDER_INTERFACE_METHODS: { name: string; description: string }[] = [
  { name: "initialize(config)", description: "Validate credentials and settings" },
  { name: "testConnection()", description: "Verify the key, read tier and quota" },
  { name: "getVoices() / getVoice(id)", description: "List and describe voices" },
  { name: "textToSpeech(req)", description: "Synthesize audio" },
  { name: "streamSpeech(req)", description: "Low-latency streaming audio" },
  { name: "speechToText(req)", description: "Transcribe caller audio" },
  { name: "createVoiceClone / deleteVoiceClone", description: "Manage cloned voices" },
  { name: "previewVoice(id)", description: "Short voice samples" },
  { name: "healthCheck()", description: "Latency, status and quota" },
];
