import { HttpException } from '#app/utils/http-exceptions.js';
import { asVoiceProviderError } from './voice-provider.error.js';

/**
 * Turns a provider failure into the platform's error body (`{ message, code, details }`), which the
 * error middleware renders with the request id. Vendor messages are kept (they are
 * user-facing and contain no secrets); unknown failures get a generic message.
 */
export function toVoiceHttpException(e: unknown): HttpException {
  if (e instanceof HttpException) return e;
  const err = asVoiceProviderError(e);
  return new HttpException(
    {
      message: err.message,
      code: `VOICE_${err.code}`,
      details: { providerStatus: err.providerStatus, retryable: err.retryable, retryAfterSec: err.retryAfterSec },
    },
    err.status,
  );
}

/** Platform-level (non-provider) voice errors. */
export const voiceError = (status: number, code: string, message: string, details?: Record<string, unknown>) =>
  new HttpException({ message, code, ...(details ? { details } : {}) }, status);
