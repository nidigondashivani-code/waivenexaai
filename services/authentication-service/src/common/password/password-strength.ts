import { isCommonPassword } from './common-passwords.js';
import {
  checkPasswordPolicy,
  emailFragments,
  type PasswordCheck,
  type PasswordPolicyResult,
} from './password-policy.js';

export type PasswordScore = 0 | 1 | 2 | 3 | 4;

export const SCORE_LABELS = ['very-weak', 'weak', 'fair', 'strong', 'very-strong'] as const;
export type PasswordScoreLabel = (typeof SCORE_LABELS)[number];

export interface PasswordStrengthResult {
  score: PasswordScore;
  label: PasswordScoreLabel;
  /** True when the password satisfies the server-side policy (what /auth/register enforces). */
  valid: boolean;
  checks: Record<PasswordCheck, boolean>;
  feedback: { warning: string | null; suggestions: string[] };
  /** Rough entropy estimate in bits after pattern penalties. */
  entropyBits: number;
}

export interface ScoreOptions {
  email?: string | null;
  /** Extra user-specific words (e.g. name) that should not appear in the password. */
  userInputs?: string[];
}

const KEYBOARD_RUNS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890', 'abcdefghijklmnopqrstuvwxyz'];

const SUGGESTION_FOR: Partial<Record<PasswordCheck, string>> = {
  minLength: 'Use at least 10 characters — longer is stronger.',
  lowercase: 'Add a lowercase letter.',
  uppercase: 'Add an uppercase letter.',
  digit: 'Add a number.',
  symbol: 'Add a symbol such as ! # % or a space.',
  notContainsEmail: 'Avoid using your email address in your password.',
  notCommon: 'Avoid common passwords and predictable substitutions like @ for a.',
};

function poolSize(pw: string): number {
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/[0-9]/.test(pw)) pool += 10;
  if (/[^A-Za-z0-9]/.test(pw)) pool += 33;
  if (/[^\x00-\x7F]/.test(pw)) pool += 100;
  return Math.max(pool, 1);
}

/** Length that discounts repeats ("aaaa") and sequences ("abcd", "4321"). */
function effectiveLength(pw: string): number {
  const chars = [...pw];
  let len = 0;
  for (let i = 0; i < chars.length; i++) {
    if (i === 0) {
      len += 1;
      continue;
    }
    const prev = chars[i - 1].codePointAt(0)!;
    const cur = chars[i].codePointAt(0)!;
    const delta = cur - prev;
    len += delta === 0 || delta === 1 || delta === -1 ? 0.35 : 1;
  }
  return len;
}

function containsKeyboardRun(lower: string, minRun = 4): boolean {
  for (const row of KEYBOARD_RUNS) {
    for (let i = 0; i + minRun <= row.length; i++) {
      const seq = row.slice(i, i + minRun);
      if (lower.includes(seq) || lower.includes([...seq].reverse().join(''))) return true;
    }
  }
  return false;
}

/**
 * Pure, dependency-free password strength estimator (0–4) with user-facing feedback.
 * Mirrors the server policy so a frontend meter can match exactly what registration enforces.
 */
export function scorePassword(password: string, options: ScoreOptions = {}): PasswordStrengthResult {
  const pw = typeof password === 'string' ? password : '';
  const lower = pw.toLowerCase();
  const policy: PasswordPolicyResult = checkPasswordPolicy(pw, { email: options.email });
  const suggestions: string[] = [];
  let warning: string | null = null;

  if (pw.length === 0) {
    return {
      score: 0,
      label: SCORE_LABELS[0],
      valid: false,
      checks: policy.checks,
      feedback: { warning: null, suggestions: [SUGGESTION_FOR.minLength!] },
      entropyBits: 0,
    };
  }

  let bits = effectiveLength(pw) * Math.log2(poolSize(pw));
  let cap: PasswordScore = 4;

  if (containsKeyboardRun(lower)) {
    bits -= 12;
    warning ??= 'Sequences like "abcd", "1234" or "qwerty" are easy to guess.';
    suggestions.push('Avoid keyboard patterns and sequences.');
  }
  if (/(.)\1{2,}/u.test(pw)) {
    bits -= 8;
    warning ??= 'Repeated characters like "aaa" are easy to guess.';
    suggestions.push('Avoid repeated characters.');
  }
  if (/(19|20)\d{2}/.test(pw)) {
    bits -= 6;
    suggestions.push('Avoid years and dates that are associated with you.');
  }
  if (new Set(pw).size < 5) cap = Math.min(cap, 1) as PasswordScore;

  const personal = [
    ...emailFragments(options.email),
    ...(options.userInputs ?? [])
      .flatMap((s) => s.toLowerCase().split(/\s+/))
      .filter((s) => s.length >= 3),
  ];
  if (personal.some((p) => lower.includes(p))) {
    cap = Math.min(cap, 1) as PasswordScore;
    warning = 'Passwords containing your name or email are easy to guess.';
  }

  if (isCommonPassword(pw)) {
    cap = 0;
    warning = 'This is a very common password.';
  }

  bits = Math.max(0, bits);
  let score: PasswordScore = bits < 28 ? 0 : bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  // A password the server would reject can never look "strong" on the meter.
  if (!policy.valid) cap = Math.min(cap, 2) as PasswordScore;
  score = Math.min(score, cap) as PasswordScore;

  for (const [check, ok] of Object.entries(policy.checks) as [PasswordCheck, boolean][]) {
    const s = SUGGESTION_FOR[check];
    if (!ok && s && !suggestions.includes(s)) suggestions.unshift(s);
  }
  if (policy.valid && score < 4 && suggestions.length === 0) {
    suggestions.push('Add another word or a few more characters to make it even stronger.');
  }

  return {
    score,
    label: SCORE_LABELS[score],
    valid: policy.valid,
    checks: policy.checks,
    feedback: { warning, suggestions },
    entropyBits: Math.round(bits * 10) / 10,
  };
}
