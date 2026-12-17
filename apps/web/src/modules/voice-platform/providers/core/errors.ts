/** Provider-neutral errors. Adapters translate vendor failures into these codes. */
export type VoiceProviderErrorCode =
  | "NOT_INITIALIZED"
  | "MISSING_CREDENTIALS"
  | "INVALID_CREDENTIALS"
  | "QUOTA_EXCEEDED"
  | "RATE_LIMITED"
  | "VOICE_NOT_FOUND"
  | "UNSUPPORTED"
  | "INVALID_REQUEST"
  | "TIMEOUT"
  | "PROVIDER_UNAVAILABLE"
  | "PROVIDER_ERROR";

export class VoiceProviderError extends Error {
  constructor(
    readonly code: VoiceProviderErrorCode,
    message: string,
    /** HTTP status the platform should answer with. */
    readonly status = 502,
    readonly providerStatus: number | null = null,
  ) {
    super(message);
    this.name = "VoiceProviderError";
  }

  toJSON() {
    return { code: this.code, message: this.message, status: this.status, providerStatus: this.providerStatus };
  }
}

export const isVoiceProviderError = (e: unknown): e is VoiceProviderError => e instanceof VoiceProviderError;
