/**
 * Client-side validation. Mirrors the server policy in
 * services/authentication-service/src/common/password/password-policy.ts so users get instant feedback.
 * The server stays authoritative (it also checks a common-password list).
 */
import type { PasswordCheck } from "./api/types";

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email: string): string | null {
  const value = email.trim();
  if (!value) return "Enter your email address.";
  if (value.length > 254 || !EMAIL_RE.test(value)) return "Enter a valid email address.";
  return null;
}

export function validateName(name: string): string | null {
  const value = name.trim();
  if (!value) return "Enter your full name.";
  if (value.length > 100) return "Name must be 100 characters or fewer.";
  return null;
}

/** Email local-part fragments that must not appear in a password (same rule as the server). */
export function emailFragments(email?: string | null): string[] {
  if (!email) return [];
  const local = email.toLowerCase().split("@")[0] ?? "";
  const parts = local.split(/[._+\-]+/).filter((p) => p.length >= 4);
  return [...new Set([local, ...parts])].filter((p) => p.length >= 3);
}

export function passwordChecks(password: string, email?: string): Record<Exclude<PasswordCheck, "notCommon">, boolean> {
  const lower = password.toLowerCase();
  const length = [...password].length;
  return {
    minLength: length >= PASSWORD_MIN_LENGTH,
    maxLength: length <= PASSWORD_MAX_LENGTH,
    lowercase: /\p{Ll}/u.test(password),
    uppercase: /\p{Lu}/u.test(password),
    digit: /\p{Nd}/u.test(password),
    symbol: /[^\p{L}\p{Nd}]/u.test(password),
    notContainsEmail: !emailFragments(email).some((f) => lower.includes(f)),
  };
}

export const PASSWORD_REQUIREMENTS: { key: keyof ReturnType<typeof passwordChecks>; label: string }[] = [
  { key: "minLength", label: `${PASSWORD_MIN_LENGTH}+ characters` },
  { key: "uppercase", label: "Uppercase letter" },
  { key: "lowercase", label: "Lowercase letter" },
  { key: "digit", label: "A number" },
  { key: "symbol", label: "A symbol" },
  { key: "notContainsEmail", label: "Doesn't contain your email" },
];

export function validatePassword(password: string, email?: string): string | null {
  if (!password) return "Create a password.";
  const c = passwordChecks(password, email);
  if (!c.minLength) return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  if (!c.maxLength) return `Use at most ${PASSWORD_MAX_LENGTH} characters.`;
  if (!c.uppercase || !c.lowercase) return "Mix upper and lower case letters.";
  if (!c.digit) return "Add a number.";
  if (!c.symbol) return "Add a symbol.";
  if (!c.notContainsEmail) return "Don't include your email address.";
  return null;
}

/** Quick local 0–4 estimate used until the server score arrives. */
export function estimateScore(password: string, email?: string): 0 | 1 | 2 | 3 | 4 {
  if (!password) return 0;
  const c = passwordChecks(password, email);
  const classes = [c.lowercase, c.uppercase, c.digit, c.symbol].filter(Boolean).length;
  let score = 0;
  if (password.length >= 8) score++;
  if (c.minLength) score++;
  if (classes >= 3) score++;
  if (classes === 4 && password.length >= 14) score++;
  if (!c.notContainsEmail) score = Math.min(score, 1);
  return Math.min(4, score) as 0 | 1 | 2 | 3 | 4;
}

/** "Acme Sales EMEA!" → "acme-sales-emea" */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function validateSlug(slug: string): string | null {
  if (!slug) return "Choose a URL.";
  if (slug.length < 3) return "Use at least 3 characters.";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return "Use lowercase letters, numbers and single dashes.";
  return null;
}

/** Only allow same-origin relative redirects (prevents open redirects via ?next=). */
export function safeNext(next: string | null | undefined, fallback = "/account"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
