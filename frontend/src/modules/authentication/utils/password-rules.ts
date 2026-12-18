/**
 * Create Account validation. Rules and messages match RegisterDto on the API, so both sides accept and
 * refuse the same input (the API also refuses passwords from a common-password list). Sign-in never
 * applies these rules: existing passwords are checked only by the server.
 */
export const SIGNUP_PASSWORD_MIN = 8;
export const SIGNUP_PASSWORD_MAX = 128;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Password rules in the order they are reported: the first unmet one is shown. */
const PASSWORD_RULES: readonly { test: (pw: string) => boolean; message: string }[] = [
  { test: (pw) => [...pw].length >= SIGNUP_PASSWORD_MIN, message: `Password must contain at least ${SIGNUP_PASSWORD_MIN} characters.` },
  { test: (pw) => [...pw].length <= SIGNUP_PASSWORD_MAX, message: `Password must be ${SIGNUP_PASSWORD_MAX} characters or fewer.` },
  { test: (pw) => /\p{Lu}/u.test(pw), message: "Password must contain at least one uppercase letter." },
  { test: (pw) => /\p{Ll}/u.test(pw), message: "Password must contain at least one lowercase letter." },
  { test: (pw) => /\p{Nd}/u.test(pw), message: "Password must contain at least one number." },
  // Anything that is not a letter, a digit or whitespace.
  { test: (pw) => /[^\p{L}\p{N}\s]/u.test(pw), message: "Password must contain at least one special character." },
];

export function validateSignupName(name: string): string | undefined {
  const value = name.trim();
  if (!value) return "Full name is required.";
  if (value.length > 100) return "Full name must be 100 characters or fewer.";
}

export function validateSignupEmail(email: string): string | undefined {
  const value = email.trim();
  if (!value) return "Email address is required.";
  if (value.length > 254 || !EMAIL_RE.test(value)) return "Enter a valid email address.";
}

export function validateSignupPassword(password: string): string | undefined {
  if (!password) return "Password is required.";
  return PASSWORD_RULES.find((r) => !r.test(password))?.message;
}

export function validateSignupConfirmation(password: string, confirmPassword: string): string | undefined {
  if (!confirmPassword) return "Confirm password is required.";
  if (confirmPassword !== password) return "Passwords do not match.";
}

export function validateSignupTerms(accepted: boolean): string | undefined {
  return accepted ? undefined : "You must accept the Terms and Conditions.";
}
