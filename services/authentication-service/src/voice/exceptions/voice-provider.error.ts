/** Provider-neutral errors. Adapters translate vendor failures into these codes. */
export type VoiceProviderErrorCode =
  | 'NOT_INITIALIZED'
  | 'MISSING_CREDENTIALS'
  | 'INVALID_CREDENTIALS'
  | 'PERMISSION_DENIED'
  | 'FEATURE_UNAVAILABLE'
  | 'QUOTA_EXCEEDED'
  | 'RATE_LIMITED'
  | 'VOICE_NOT_FOUND'
  | 'UNSUPPORTED'
  | 'INVALID_REQUEST'
  | 'TIMEOUT'
  | 'CANCELLED'
  | 'PROVIDER_UNAVAILABLE'
  | 'PROVIDER_ERROR';

/** Failures worth retrying (transient), with backoff. */
export const RETRYABLE_CODES: ReadonlySet<VoiceProviderErrorCode> = new Set(['RATE_LIMITED', 'TIMEOUT', 'PROVIDER_UNAVAILABLE']);

export class VoiceProviderError extends Error {
  constructor(
    readonly code: VoiceProviderErrorCode,
    message: string,
    /** HTTP status the platform should answer with */
    readonly status = 502,
    /** Vendor HTTP status, when there was one */
    readonly providerStatus: number | null = null,
    /** Seconds the vendor asked us to wait (Retry-After) */
    readonly retryAfterSec: number | null = null,
  ) {
    super(message);
    this.name = 'VoiceProviderError';
  }

  get retryable(): boolean {
    return RETRYABLE_CODES.has(this.code);
  }
}

export const isVoiceProviderError = (e: unknown): e is VoiceProviderError => e instanceof VoiceProviderError;

/** Any thrown value as a VoiceProviderError (unknown failures become PROVIDER_ERROR). */
export function asVoiceProviderError(e: unknown): VoiceProviderError {
  if (e instanceof VoiceProviderError) return e;
  if ((e as Error)?.name === 'AbortError') return new VoiceProviderError('CANCELLED', 'The request was cancelled.', 499);
  return new VoiceProviderError('PROVIDER_ERROR', 'The voice provider failed unexpectedly.', 502);
}
