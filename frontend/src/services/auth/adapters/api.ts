import { authApi, isMfaChallenge } from "@/services/api/auth";
import { ApiError, refreshSession, tokenStore } from "@/services/api/client";
import { hasSessionHint } from "../session-hint";
import type { AuthAdapter } from "./types";

let restoring: ReturnType<typeof loadProfile> | undefined;
/**
 * The profile of the current session, or null when the session is gone (401/403). A transient
 * failure (network, 5xx) is retried once instead of signing the person out.
 */
async function loadProfile() {
  for (let attempt = 0; ; attempt++) {
    try {
      return await authApi.me();
    } catch (err) {
      const signedOut = err instanceof ApiError && (err.status === 401 || err.status === 403);
      if (signedOut) return null;
      if (attempt >= 1 || !(err instanceof ApiError) || (err.status > 0 && err.status < 500)) throw err;
      await new Promise((r) => setTimeout(r, 800));
    }
  }
}

/**
 * backend: short-lived JWT access token kept in memory, rotated with an
 * httpOnly refresh cookie. Anonymous visitors (no session hint) never call the API.
 */
export const apiAuthAdapter: AuthAdapter = {
  kind: "api",
  async restore() {
    if (!hasSessionHint()) return null;
    restoring ??= refreshSession()
      .then((session) => session ? loadProfile() : null)
      .finally(() => { restoring = undefined; });
    return restoring;
  },
  async signIn({ email, password, rememberMe }) {
    const result = await authApi.login({ email, password, rememberMe });
    if (isMfaChallenge(result)) return { status: "mfa-required", challenge: result };
    tokenStore.set(result.accessToken);
    // Let a failure surface: treating it as "no profile" would bounce the user back to /login.
    return { status: "signed-in", me: await authApi.me() };
  },
  async establish(auth) {
    tokenStore.set(auth.accessToken);
    return authApi.me();
  },
  loadProfile,
  async signOut() {
    try {
      await authApi.logout();
    } catch {
      // The server session may already be gone; sign out locally regardless.
    }
    tokenStore.set(null);
  },
  onSessionEnded: (listener) => tokenStore.subscribe((auth) => !auth && listener()),
};
