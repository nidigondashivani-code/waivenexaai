import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { sha256 } from '#common/services/security/crypto.js';

/**
 * RFC 6238 TOTP (HMAC-SHA1, 6 digits, 30 s step) and RFC 4648 base32, using node:crypto only.
 * Compatible with Google Authenticator, Microsoft Authenticator, 1Password, Authy, etc.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const TOTP_DIGITS = 6;
export const TOTP_STEP_SECONDS = 30;

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) throw new Error('Invalid base32 character');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** 160-bit secret (the RFC 4226 recommended length), base32 encoded. */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

/** HOTP value for one counter (RFC 4226 dynamic truncation). */
export function hotp(secret: string, counter: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const code = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** TOTP_DIGITS;
  return code.toString().padStart(TOTP_DIGITS, '0');
}

export const totpCounter = (atMs = Date.now()) => Math.floor(atMs / 1000 / TOTP_STEP_SECONDS);

export function totp(secret: string, atMs = Date.now()): string {
  return hotp(secret, totpCounter(atMs));
}

/**
 * Checks a code against the current step and ±`window` steps (clock drift).
 * Returns the matching counter (so callers can reject replays), or null.
 */
export function verifyTotp(secret: string, code: string, window = 1, atMs = Date.now()): number | null {
  const normalized = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(normalized)) return null;
  const now = totpCounter(atMs);
  const given = Buffer.from(normalized);
  let match: number | null = null;
  // Check every candidate (no early exit) to keep timing independent of which step matched.
  for (let c = now - window; c <= now + window; c++) {
    if (c < 0) continue;
    if (timingSafeEqual(Buffer.from(hotp(secret, c)), given) && match === null) match = c;
  }
  return match;
}

/** `otpauth://totp/Issuer:account?secret=…&issuer=…` for authenticator apps (rendered as a QR code). */
export function otpauthUrl(issuer: string, account: string, secret: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

// ── Recovery codes ─────────────────────────────────────────────────────────

export const RECOVERY_CODE_COUNT = 10;

/** Normalises user input: lower-case, no spaces or dashes. */
export const normalizeRecoveryCode = (code: string) => code.toLowerCase().replace(/[\s-]/g, '');

export const hashRecoveryCode = (code: string) => sha256(`wn-recovery:${normalizeRecoveryCode(code)}`);

/** Ten single-use codes like `7hc2q-xk4mz` (50 bits of entropy each). */
export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  return Array.from({ length: count }, () => {
    const raw = base32Encode(randomBytes(7)).slice(0, 10).toLowerCase();
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}
