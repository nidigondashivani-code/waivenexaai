import { createHash } from 'node:crypto';

/**
 * Output format helpers. Formats follow the ElevenLabs naming (`codec_samplerate[_bitrate]`), which
 * the platform uses as its neutral vocabulary; other adapters map from it.
 */
export function contentTypeOf(format: string): string {
  if (format.startsWith('mp3')) return 'audio/mpeg';
  if (format.startsWith('pcm')) return 'audio/pcm';
  if (format.startsWith('ulaw')) return 'audio/basic';
  if (format.startsWith('alaw')) return 'audio/x-alaw-basic';
  if (format.startsWith('opus')) return 'audio/ogg';
  if (format.startsWith('wav')) return 'audio/wav';
  return 'application/octet-stream';
}

/** Bytes per second of audio for a format, or null when it cannot be derived. */
export function bytesPerSecond(format: string): number | null {
  const [codec, rate, kbps] = format.split('_');
  const sampleRate = Number(rate);
  if (codec === 'mp3' || codec === 'opus') return Number(kbps) > 0 ? (Number(kbps) * 1000) / 8 : null;
  if ((codec === 'pcm' || codec === 'wav') && sampleRate > 0) return sampleRate * 2; // 16-bit mono
  if ((codec === 'ulaw' || codec === 'alaw') && sampleRate > 0) return sampleRate; // 8-bit mono
  return null;
}

/** Audio duration estimated from its size (constant-bitrate formats). */
export function estimateDurationSec(sizeBytes: number, format: string): number {
  const bps = bytesPerSecond(format);
  return bps ? Math.round((sizeBytes / bps) * 100) / 100 : 0;
}

/** Estimated USD cost at the provider's list price. */
export const estimateCost = (characters: number, costPer1kChars: number) => Math.round(((characters / 1000) * costPer1kChars) * 1e6) / 1e6;

export const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

/** "sk_live_abcd…" → "sk_l••••abcd"; never reveals more than 8 characters. */
export const maskKey = (last4: string | null | undefined, prefix = '') => (last4 ? `${prefix.slice(0, 4)}••••${last4}` : null);
