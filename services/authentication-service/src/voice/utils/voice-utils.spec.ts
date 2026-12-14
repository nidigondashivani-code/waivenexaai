import { describe, expect, it, jest } from '@jest/globals';
import { VoiceProviderError } from '../exceptions/voice-provider.error.js';
import { voiceSettingsErrors } from '../validators/voice.validators.js';
import { bytesPerSecond, contentTypeOf, estimateCost, estimateDurationSec } from './audio.js';
import { withRetry } from './retry.js';
import { applyPronunciation, chunkText, normalizeText } from './text.js';

describe('chunkText', () => {
  it('keeps short text whole', () => {
    expect(chunkText('Hello world.', 100)).toEqual(['Hello world.']);
    expect(chunkText('   ', 100)).toEqual([]);
  });

  it('splits long text at sentence boundaries within the limit and loses nothing', () => {
    const sentences = Array.from({ length: 60 }, (_, i) => `This is sentence number ${i + 1} of the long text.`);
    const text = sentences.join(' ');
    const chunks = chunkText(text, 500);
    expect(chunks.length).toBeGreaterThan(4);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(500);
      expect(c).toMatch(/\.$/);
    }
    expect(chunks.join(' ')).toBe(text);
  });

  it('prefers paragraphs, falls back to clauses / words, and splits a single huge word', () => {
    expect(chunkText(`${'a'.repeat(30)}\n\n${'b'.repeat(30)}`, 40)).toEqual(['a'.repeat(30), 'b'.repeat(30)]);
    expect(chunkText('one two three four five six seven', 15).every((c) => c.length <= 15)).toBe(true);
    expect(chunkText('x'.repeat(25), 10)).toEqual(['x'.repeat(10), 'x'.repeat(10), 'x'.repeat(5)]);
  });
});

describe('text preparation', () => {
  it('normalizes whitespace and strips control characters', () => {
    expect(normalizeText('  Hi\u0007  there\r\n\n\n\nfriend  ')).toBe('Hi there\n\nfriend');
  });

  it('applies alias rules (case-insensitive by default) and phonemes only when supported', () => {
    const rules = [
      { id: '1', term: 'WaiveNexa', replacement: 'wave nexa', type: 'alias' as const, alphabet: null, caseSensitive: false },
      { id: '2', term: 'GIF', replacement: 'dʒɪf', type: 'phoneme' as const, alphabet: 'ipa' as const, caseSensitive: true },
    ];
    expect(applyPronunciation('Welcome to waivenexa. A GIF.', rules)).toBe('Welcome to wave nexa. A GIF.');
    expect(applyPronunciation('A GIF', rules, { phonemes: true })).toBe('A <phoneme alphabet="ipa" ph="dʒɪf">GIF</phoneme>');
  });
});

describe('audio estimates', () => {
  it('derives content types, bitrates, durations and cost', () => {
    expect(contentTypeOf('mp3_44100_128')).toBe('audio/mpeg');
    expect(contentTypeOf('pcm_16000')).toBe('audio/pcm');
    expect(bytesPerSecond('mp3_44100_128')).toBe(16_000);
    expect(bytesPerSecond('pcm_24000')).toBe(48_000);
    expect(bytesPerSecond('ulaw_8000')).toBe(8000);
    expect(estimateDurationSec(32_000, 'mp3_44100_128')).toBe(2);
    expect(estimateDurationSec(1000, 'weird')).toBe(0);
    expect(estimateCost(2500, 0.18)).toBe(0.45);
  });
});

describe('withRetry', () => {
  const sleep = jest.fn(async (_ms: number) => undefined);

  it('retries transient failures with backoff, honouring Retry-After', async () => {
    sleep.mockClear();
    const onRetry = jest.fn();
    let n = 0;
    const r = await withRetry(
      async () => {
        n++;
        if (n === 1) throw new VoiceProviderError('RATE_LIMITED', 'slow down', 429, 429, 2);
        if (n === 2) throw new VoiceProviderError('PROVIDER_UNAVAILABLE', 'down', 503);
        return 'ok';
      },
      { retries: 3, sleep, onRetry },
    );
    expect(r).toEqual({ value: 'ok', retries: 2 });
    expect(sleep.mock.calls[0]![0]).toBe(2000);
    expect(sleep.mock.calls[1]![0]).toBeGreaterThanOrEqual(600);
    expect(onRetry).toHaveBeenCalledTimes(2);
  });

  it('does not retry permanent failures and gives up after the retry budget', async () => {
    let n = 0;
    await expect(withRetry(async () => { n++; throw new VoiceProviderError('INVALID_CREDENTIALS', 'bad key', 401); }, { retries: 3, sleep })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(n).toBe(1);
    n = 0;
    await expect(withRetry(async () => { n++; throw new VoiceProviderError('TIMEOUT', 'slow', 504); }, { retries: 2, sleep })).rejects.toMatchObject({ code: 'TIMEOUT' });
    expect(n).toBe(3);
  });

  it('turns unknown errors into PROVIDER_ERROR', async () => {
    await expect(withRetry(async () => { throw new Error('boom'); }, { retries: 2, sleep })).rejects.toMatchObject({ code: 'PROVIDER_ERROR' });
  });
});

describe('voice settings validation', () => {
  const full = { pitch: 0, speed: 1, stability: 0.5, similarity: 0.75, style: 0, volume: 0.9, pauseMs: 0, emotion: 'neutral', speakerBoost: true };

  it('accepts complete and partial settings in range', () => {
    expect(voiceSettingsErrors(full, false)).toEqual([]);
    expect(voiceSettingsErrors({ stability: 0.2 }, true)).toEqual([]);
    expect(voiceSettingsErrors(undefined, true)).toEqual([]);
  });

  it('rejects out-of-range values, wrong types, unknown keys and missing fields', () => {
    expect(voiceSettingsErrors({ ...full, stability: 2 }, false)).toEqual(['settings.stability must be a number from 0 to 1']);
    expect(voiceSettingsErrors({ speakerBoost: 'yes' }, true)).toEqual(['settings.speakerBoost must be a boolean']);
    expect(voiceSettingsErrors({ apiKey: 'x' }, true)).toEqual(['settings.apiKey is not a voice setting']);
    expect(voiceSettingsErrors({ stability: 0.5 }, false).length).toBeGreaterThan(5);
    expect(voiceSettingsErrors([], true)).toEqual(['settings must be an object']);
  });
});
