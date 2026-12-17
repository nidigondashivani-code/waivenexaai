/** Headers that carry tenant provider credentials to the voice gateway. */
export const PROVIDER_KEY_HEADER = 'x-voice-provider-key';
export const PROVIDER_CONFIG_HEADER = 'x-voice-provider-config';

/** Hosts each provider's base URL may point at (credentials are never sent anywhere else). */
export const GATEWAY_ALLOWED_HOSTS: Record<string, RegExp> = {
  elevenlabs: /^(api\.elevenlabs\.io|api\.[a-z0-9-]+\.elevenlabs\.io|api\.[a-z0-9-]+\.residency\.elevenlabs\.io)$/,
};

/** `METHOD operation[/:id]` pairs the gateway answers. */
export const GATEWAY_ROUTES: ReadonlySet<string> = new Set([
  'POST test',
  'POST health',
  'GET voices',
  'GET voices/:id',
  'POST tts',
  'POST stream',
  'POST preview',
  'POST stt',
  'POST clones',
  'DELETE clones/:id',
]);

/** Development-only fallback key per provider (never used in production). */
export const GATEWAY_ENV_KEYS = { elevenlabs: 'ELEVENLABS_API_KEY' } as const;

export const GATEWAY_MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const GATEWAY_MAX_TEXT = 5000;
