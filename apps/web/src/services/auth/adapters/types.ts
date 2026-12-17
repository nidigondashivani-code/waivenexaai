import type { AuthProviderKind } from "@/config/runtime";
import type { MfaChallenge } from "@/services/api/auth";
import type { AuthResponse, MeResponse } from "@/services/api/types";

export interface SignInInput {
  email: string;
  password: string;
  rememberMe: boolean;
}

export type SignInResult = { status: "signed-in"; me: MeResponse } | { status: "mfa-required"; challenge: MfaChallenge };

/**
 * The seam between the app and whoever signs people in. AuthProvider (and so every page) only
 * talks to this interface; swapping dummy auth for the JWT API or Supabase Auth means adding an
 * adapter and selecting it in ./index.ts.
 *
 * Failures are thrown as ApiError with the API's codes (INVALID_CREDENTIALS, EMAIL_NOT_VERIFIED …),
 * which the auth pages already explain to the user.
 */
export interface AuthAdapter {
  readonly kind: AuthProviderKind;
  /** Restore an existing session on page load. Null when signed out. */
  restore(): Promise<MeResponse | null>;
  signIn(input: SignInInput): Promise<SignInResult>;
  /** Adopt a session issued by another flow (email verification, invitation, 2FA, OAuth callback). */
  establish(auth: AuthResponse): Promise<MeResponse | null>;
  /** Reload the profile and memberships of the current session. */
  loadProfile(): Promise<MeResponse | null>;
  signOut(): Promise<void>;
  /** Called when the session ends on its own (expired, revoked, signed out in another tab). */
  onSessionEnded(listener: () => void): () => void;
  /** Called when a restored profile turns out to have changed (providers that restore from a cache). */
  onProfileChanged?(listener: (me: MeResponse) => void): () => void;
}
