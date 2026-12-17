import { generateOpaqueToken, hmacSha256, safeEqualHex } from '#common/services/security/crypto.js';

export const SIGNATURE_HEADER = 'X-WaiveNexa-Signature';
export const EVENT_HEADER = 'X-WaiveNexa-Event';
export const DELIVERY_HEADER = 'X-WaiveNexa-Delivery';
export const SECRET_PREFIX = 'whsec_';

export function generateWebhookSecret(): { secret: string; prefix: string } {
  const secret = `${SECRET_PREFIX}${generateOpaqueToken(32)}`;
  return { secret, prefix: secret.slice(0, 12) };
}

/** `t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<body>")>` */
export function signPayload(secret: string, body: string, timestamp = Math.floor(Date.now() / 1000)): string {
  return `t=${timestamp},v1=${hmacSha256(secret, `${timestamp}.${body}`)}`;
}

/**
 * Receiver-side verification (also used by tests and documented in the dashboard): recompute the
 * HMAC over `${t}.${rawBody}` and reject stale timestamps to stop replays.
 */
export function verifySignature(secret: string, body: string, header: string, toleranceSeconds = 300, now = Date.now()): boolean {
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=', 2) as [string, string]));
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !parts.v1) return false;
  if (Math.abs(now / 1000 - t) > toleranceSeconds) return false;
  return safeEqualHex(hmacSha256(secret, `${t}.${body}`), parts.v1);
}
