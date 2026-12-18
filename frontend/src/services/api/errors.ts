import { ApiError } from "./client";

/** User-facing copy for a failed password or 2FA sign-in. Never includes server internals. */
export function signInErrorMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return "We couldn't sign you in because this page ran into a problem. Reload it and try again.";
  if (err.code === "INVALID_CREDENTIALS") return "Incorrect email or password.";
  if (err.code === "MFA_CODE_INVALID") {
    const left = err.details?.attemptsRemaining;
    return `That code didn't work.${typeof left === "number" ? ` ${left} attempt${left === 1 ? "" : "s"} left.` : ""}`;
  }
  if (err.status === 429) return "Too many attempts. Please wait a minute and try again.";
  if (err.status >= 500) return "The sign-in service is temporarily unavailable. Please try again in a few minutes.";
  return err.message; // Status 0 (network) and business errors already have readable copy.
}

/** User-facing copy for OAuth error codes sent to /auth/callback?status=error&error=CODE. */
export const OAUTH_ERRORS: Record<string, string> = {
  OAUTH_PROVIDER_DISABLED: "That sign-in provider isn't available.",
  OAUTH_EMAIL_REQUIRED: "Your account didn't share an email address. Allow email access and try again.",
  OAUTH_EMAIL_UNVERIFIED: "Your provider email isn't verified. Verify it with the provider, or sign up with email.",
  OAUTH_FAILED: "Social sign-in failed. Please try again.",
  OAUTH_LINK_REQUIRED: "An account already uses this email. Sign in with your email and password instead.",
  SSO_NOT_AVAILABLE: "Single sign-on isn't set up for this organization.",
  SSO_NOT_A_MEMBER: "Your account isn't a member of this organization. Ask an admin to invite you.",
  SSO_ACCOUNT_SHARED: "This account belongs to more than one organization, so it can't use this organization's single sign-on. Sign in with your password instead.",
  SSO_STATE_INVALID: "The sign-in request expired. Please start again.",
  SSO_TOKEN_INVALID: "Your identity provider returned an invalid response. Please try again or contact your admin.",
  SSO_EMAIL_UNVERIFIED: "Your identity provider hasn't verified your email address.",
  SSO_EMAIL_REQUIRED: "Your identity provider didn't share an email address.",
  SSO_PROVIDER_UNREACHABLE: "We couldn't reach your identity provider. Please try again shortly.",
  SSO_CODE_REJECTED: "Your identity provider rejected the sign-in. Please try again.",
  SSO_DENIED: "Sign-in was cancelled at your identity provider.",
  EMAIL_DOMAIN_NOT_ALLOWED: "Your email domain isn't allowed for this organization.",
};

export const oauthErrorMessage = (code: string | null) => (code ? (OAUTH_ERRORS[code] ?? OAUTH_ERRORS.OAUTH_FAILED!) : null);
