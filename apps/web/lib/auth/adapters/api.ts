import { authApi, isMfaChallenge } from "@/lib/api/auth";
import { refreshSession, tokenStore } from "@/lib/api/client";
import { hasSessionHint } from "../session-hint";
import type { AuthAdapter } from "./types";

const loadProfile = () => authApi.me().catch(() => null);

/**
 * services/authentication-service: short-lived JWT access token kept in memory, rotated with an
 * httpOnly refresh cookie. Anonymous visitors (no session hint) never call the API.
 */
export const apiAuthAdapter: AuthAdapter = {
  kind: "api",
  async restore() {
    if (!hasSessionHint()) return null;
    return (await refreshSession()) ? loadProfile() : null;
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
