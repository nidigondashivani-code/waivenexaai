import { isCommonPassword } from './common-passwords.js';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

export type PasswordCheck =
  | 'minLength'
  | 'maxLength'
  | 'lowercase'
  | 'uppercase'
  | 'digit'
  | 'symbol'
  | 'notCommon'
  | 'notContainsEmail';

export const PASSWORD_CHECK_MESSAGES: Record<PasswordCheck, string> = {
  minLength: `Password must be at least ${PASSWORD_MIN_LENGTH} characters long`,
  maxLength: `Password must be at most ${PASSWORD_MAX_LENGTH} characters long`,
  lowercase: 'Password must contain a lowercase letter',
  uppercase: 'Password must contain an uppercase letter',
  digit: 'Password must contain a digit',
  symbol: 'Password must contain a symbol',
  notCommon: 'Password is too common',
  notContainsEmail: 'Password must not contain your email address',
};

export interface PasswordPolicyContext {
  email?: string | null;
}

export interface PasswordPolicyResult {
  valid: boolean;
  checks: Record<PasswordCheck, boolean>;
  /** Messages for each failed check, in a stable order. */
  errors: string[];
}

/** Email local-part fragments that must not appear in the password. */
export function emailFragments(email?: string | null): string[] {
  if (!email) return [];
  const local = email.toLowerCase().split('@')[0] ?? '';
  const parts = local.split(/[._+\-]+/).filter((p) => p.length >= 4);
  return [...new Set([local, ...parts])].filter((p) => p.length >= 3);
}

export function checkPasswordPolicy(password: string, ctx: PasswordPolicyContext = {}): PasswordPolicyResult {
  const pw = typeof password === 'string' ? password : '';
  const lower = pw.toLowerCase();
  const checks: Record<PasswordCheck, boolean> = {
    minLength: [...pw].length >= PASSWORD_MIN_LENGTH,
    maxLength: [...pw].length <= PASSWORD_MAX_LENGTH,
    lowercase: /\p{Ll}/u.test(pw),
    uppercase: /\p{Lu}/u.test(pw),
    digit: /\p{Nd}/u.test(pw),
    symbol: /[^\p{L}\p{Nd}]/u.test(pw),
    notCommon: pw.length > 0 && !isCommonPassword(pw),
    notContainsEmail: !emailFragments(ctx.email).some((f) => lower.includes(f)),
  };
  const errors = (Object.keys(checks) as PasswordCheck[])
    .filter((k) => !checks[k])
    .map((k) => PASSWORD_CHECK_MESSAGES[k]);
  return { valid: errors.length === 0, checks, errors };
}
