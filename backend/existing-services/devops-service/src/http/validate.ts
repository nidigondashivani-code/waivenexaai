import { parseDuration } from '../providers/prometheus.ts';
import { badRequest } from './errors.ts';

export function intQuery(query: URLSearchParams, name: string, fallback: number, min: number, max: number): number {
  const raw = query.get(name);
  if (raw === null || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) throw badRequest('INVALID_QUERY', `${name} must be an integer between ${min} and ${max}`);
  return n;
}

export function body(value: unknown): Record<string, unknown> {
  if (value === undefined || value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) throw badRequest('INVALID_BODY', 'Request body must be a JSON object');
  return value as Record<string, unknown>;
}

export function optionalInt(source: Record<string, unknown>, name: string, min: number, max: number): number | undefined {
  const v = source[name];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw badRequest('INVALID_BODY', `${name} must be an integer between ${min} and ${max}`);
  return v;
}

export function requiredInt(source: Record<string, unknown>, name: string, min: number, max: number): number {
  const v = optionalInt(source, name, min, max);
  if (v === undefined) throw badRequest('INVALID_BODY', `${name} is required`);
  return v;
}

export function optionalString(source: Record<string, unknown>, name: string, pattern: RegExp, maxLength = 256): string | undefined {
  const v = source[name];
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string' || v.length > maxLength || !pattern.test(v)) throw badRequest('INVALID_BODY', `${name} is invalid`);
  return v;
}

export function requiredString(source: Record<string, unknown>, name: string, pattern: RegExp, maxLength = 256): string {
  const v = optionalString(source, name, pattern, maxLength);
  if (v === undefined) throw badRequest('INVALID_BODY', `${name} is required`);
  return v;
}

/**
 * Time window from `since` (duration, default 1h) or `start`/`end` (ISO-8601). Returns nanoseconds for Loki.
 * Capped at 30 days to keep queries bounded.
 */
export function timeRange(query: URLSearchParams, defaultSince = '1h'): { startNs: bigint; endNs: bigint } {
  const now = Date.now();
  const startRaw = query.get('start');
  const endRaw = query.get('end');
  let start: number;
  let end = now;
  if (startRaw) {
    start = Date.parse(startRaw);
    if (Number.isNaN(start)) throw badRequest('INVALID_QUERY', 'start must be an ISO-8601 time');
    if (endRaw) {
      end = Date.parse(endRaw);
      if (Number.isNaN(end)) throw badRequest('INVALID_QUERY', 'end must be an ISO-8601 time');
    }
  } else {
    start = now - parseDuration(query.get('since') || defaultSince) * 1000;
  }
  if (end <= start) throw badRequest('INVALID_QUERY', 'end must be after start');
  if (end - start > 30 * 86_400_000) throw badRequest('INVALID_QUERY', 'The time window is limited to 30 days');
  return { startNs: BigInt(start) * 1_000_000n, endNs: BigInt(end) * 1_000_000n };
}

export const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
export const LABEL_SELECTOR = /^[A-Za-z0-9_./=,!-]{1,256}$/;
