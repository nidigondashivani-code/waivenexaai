import { BadRequestException } from '#app/utils/http-exceptions.js';

/**
 * Hand validators for the knowledge API's loosely typed JSON bodies. Each throws a 400 with a
 * stable message, so clients see the same errors whichever field fails.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Expected an object.');
  return value as Record<string, unknown>;
}

export function string(value: unknown, max: number, fallback?: string): string {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new BadRequestException(`Expected text of 1–${max} characters.`);
  return value.trim();
}

export function id(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new BadRequestException('Invalid resource ID.');
  return value;
}

export function optionalId(value: unknown): string | null {
  return value ? id(value) : null;
}

export function integer(value: unknown, min: number, max: number, fallback: number) {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new BadRequestException(`Expected an integer between ${min} and ${max}.`);
  }
  return value;
}

export function boolean(value: unknown, fallback: boolean) {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw new BadRequestException('Expected a boolean.');
  return value;
}

export function choice<T extends string>(value: unknown, choices: readonly T[], fallback: T): T {
  if (value === undefined) return fallback;
  if (!choices.includes(value as T)) throw new BadRequestException('Invalid option.');
  return value as T;
}

export function tags(value: unknown, fallback: string[] = []) {
  if (value === undefined) return fallback;
  if (!Array.isArray(value) || value.length > 32) throw new BadRequestException('Use at most 32 tags.');
  return [...new Set(value.map((tag) => string(tag, 64)))];
}

export function url(value: unknown) {
  try {
    const parsed = new URL(string(value, 2048));
    if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) return parsed.href;
  } catch { /* Report a consistent validation error. */ }
  throw new BadRequestException('Enter a valid HTTP or HTTPS URL.');
}
