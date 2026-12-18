import { ApiError } from "@/services/api/client";
import type { MeResponse } from "@/services/api/types";
import { readCachedProfile, readSession, SESSION_STORAGE_KEY } from "@/services/mock/session";
import type { AuthAdapter } from "./types";

/** Loaded on demand: the mock database (and its seed data) never ships in builds that use a real auth provider. */
const mock = () => import("@/services/mock/auth");

const MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: "Incorrect email or password.",
  EMAIL_NOT_VERIFIED: "Verify your email address to sign in.",
  ACCOUNT_DISABLED: "This account has been deactivated. Contact your administrator.",
};

const ended = new Set<() => void>();
const profiles = new Set<(me: MeResponse) => void>();

/** Re-read the profile from the mock database after showing the cached copy. */
function revalidate(cached: MeResponse) {
  void mock()
    .then((m) => m.currentProfile())
    // Couldn't load the mock (offline, failed chunk): keep the cached session.
    .catch(() => undefined)
    .then((me) => {
      if (me === undefined) return;
      if (!me) ended.forEach((fn) => fn());
      else if (JSON.stringify(me) !== JSON.stringify(cached)) profiles.forEach((fn) => fn(me));
    });
}

/**
 * Dummy authentication for development: the demo accounts (src/services/auth/demo-accounts.ts) and any
 * account created in the app, checked against the mock database. The session lives in
 * localStorage (`wn_session`); no tokens, no server.
 *
 * Restoring a session reads only localStorage (the session and a cached profile), so pages render
 * straight away. Signed-out visitors never download the mock database.
 */
export const mockAuthAdapter: AuthAdapter = {
  kind: "mock",
  async restore() {
    if (!readSession()) return null;
    const cached = readCachedProfile();
    if (cached) {
      revalidate(cached);
      return cached;
    }
    return (await mock()).currentProfile();
  },
  async signIn({ email, password, rememberMe }) {
    const m = await mock();
    const result = m.signIn(email, password, rememberMe);
    if (!result.ok) {
      throw new ApiError(result.code === "ACCOUNT_DISABLED" ? 403 : 401, {
        statusCode: 401,
        error: result.code,
        code: result.code,
        message: MESSAGES[result.code] ?? "Sign-in failed.",
        requestId: null,
      });
    }
    const me = m.currentProfile();
    if (!me) throw new ApiError(401, { message: "Session unavailable. Please sign in again." });
    return { status: "signed-in", me };
  },
  async establish() {
    // Mock flows (verify email, invitations) already stored the session.
    return (await mock()).currentProfile();
  },
  async loadProfile() {
    return (await mock()).currentProfile();
  },
  async signOut() {
    if (readSession()) (await mock()).signOut();
  },
  onSessionEnded(listener) {
    // Signing out in another tab removes the stored session.
    const onStorage = (e: StorageEvent) => {
      if (e.key === SESSION_STORAGE_KEY && !e.newValue) listener();
    };
    ended.add(listener);
    window.addEventListener("storage", onStorage);
    return () => {
      ended.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  },
  onProfileChanged(listener) {
    profiles.add(listener);
    return () => {
      profiles.delete(listener);
    };
  },
};
