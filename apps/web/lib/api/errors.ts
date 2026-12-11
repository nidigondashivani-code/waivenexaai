/** User-facing copy for OAuth error codes sent to /auth/callback?status=error&error=CODE. */
export const OAUTH_ERRORS: Record<string, string> = {
  OAUTH_PROVIDER_DISABLED: "That sign-in provider isn't available.",
  OAUTH_EMAIL_REQUIRED: "Your account didn't share an email address. Allow email access and try again.",
  OAUTH_EMAIL_UNVERIFIED: "Your provider email isn't verified. Verify it with the provider, or sign up with email.",
  OAUTH_FAILED: "Social sign-in failed. Please try again.",
};

export const oauthErrorMessage = (code: string | null) => (code ? (OAUTH_ERRORS[code] ?? OAUTH_ERRORS.OAUTH_FAILED!) : null);
