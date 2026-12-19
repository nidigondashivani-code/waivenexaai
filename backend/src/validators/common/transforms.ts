import { Transform } from 'class-transformer';

/** Trim + lower-case emails before validation so lookups are case-insensitive. */
export const NormalizeEmail = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value));

export const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
