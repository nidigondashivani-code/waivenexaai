import { asVoiceProviderError, type VoiceProviderError } from '#app/services/voice/exceptions/voice-provider.error.js';

export interface RetryOptions {
  /** Retries after the first attempt */
  retries: number;
  /** First backoff, doubled each time (with ±25 % jitter) */
  baseDelayMs?: number;
  maxDelayMs?: number;
  signal?: AbortSignal;
  onRetry?: (error: VoiceProviderError, attempt: number, delayMs: number) => void;
  /** Injected in tests */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export interface RetryResult<T> {
  value: T;
  /** Retries it took (0 = first attempt succeeded) */
  retries: number;
}

const defaultSleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      },
      { once: true },
    );
  });

/**
 * Runs `fn`, retrying transient provider failures (rate limits, timeouts, 5xx) with exponential
 * backoff and jitter. A provider's Retry-After wins over the computed delay (capped at maxDelayMs).
 * Non-retryable errors (bad key, invalid request, quota) are thrown at once.
 */
export async function withRetry<T>(fn: (attempt: number) => Promise<T>, opts: RetryOptions): Promise<RetryResult<T>> {
  const base = opts.baseDelayMs ?? 400;
  const cap = opts.maxDelayMs ?? 8000;
  const sleep = opts.sleep ?? defaultSleep;
  for (let attempt = 0; ; attempt++) {
    try {
      return { value: await fn(attempt), retries: attempt };
    } catch (e) {
      const err = asVoiceProviderError(e);
      if (!err.retryable || attempt >= opts.retries || opts.signal?.aborted) throw err;
      const computed = base * 2 ** attempt * (0.75 + Math.random() * 0.5);
      const delay = Math.round(Math.min(cap, err.retryAfterSec != null ? err.retryAfterSec * 1000 : computed));
      opts.onRetry?.(err, attempt + 1, delay);
      await sleep(delay, opts.signal);
    }
  }
}
