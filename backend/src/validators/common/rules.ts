import { body, type ValidationChain } from 'express-validator';

type Test = (value: unknown, body: Record<string, unknown>) => boolean;
type Message = string | ((value: unknown, body: Record<string, unknown>) => string);

export interface FieldOptions {
  /** Missing and null values are accepted. */
  optional?: boolean;
  /** Runs before the checks, on text only. */
  clean?: (value: string) => string;
}

export interface FieldRule {
  field: string;
  chain: ValidationChain;
}

/** One body field: every failing check reports its message, in order. */
export function field(name: string, options: FieldOptions, ...checks: [Test, Message][]): FieldRule {
  const { clean, optional } = options;
  let chain = body(name);
  if (clean) chain = chain.customSanitizer((value: unknown) => (typeof value === 'string' ? clean(value) : value));
  if (optional) chain = chain.optional({ values: 'null' });
  for (const [test, message] of checks) {
    chain = chain
      .custom((value: unknown, { req }) => test(value, req.body as Record<string, unknown>))
      .withMessage((value: unknown, { req }) => (typeof message === 'string' ? message : message(value, req.body as Record<string, unknown>)));
  }
  return { field: name, chain };
}

const text = (value: unknown): value is string => typeof value === 'string';

export const isText: Test = text;
export const isFlag: Test = (value) => typeof value === 'boolean';
export const notEmpty: Test = (value) => value !== '' && value !== null && value !== undefined;
export const minLength = (min: number): Test => (value) => text(value) && value.length >= min;
export const maxLength = (max: number): Test => (value) => text(value) && value.length <= max;
export const matches = (pattern: RegExp): Test => (value) => text(value) && pattern.test(value);

export const trim = (value: string) => value.trim();
/** Trim + lower-case, so lookups are case-insensitive. */
export const normalizeEmail = (value: string) => value.trim().toLowerCase();
