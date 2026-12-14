import { ApiError } from "@/lib/api/client";
import { DEMO_PASSWORD } from "../demo-accounts";
import type { AuthAdapter } from "./types";

/** Loaded on demand: mock code never ships in builds that use a real auth provider. */
const mock = () => import("@/lib/mock/auth");

const MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: "Incorrect email or password.",
  EMAIL_NOT_VERIFIED: "Verify your email address to sign in.",
  ACCOUNT_DISABLED: "This account has been deactivated. Contact your administrator.",
};

/**
 * Dummy authentication for development: the demo accounts (lib/auth/demo-accounts.ts) and any
 * account created in the app, checked against the mock database. The session lives in
 * localStorage (`wn_session`); no tokens, no server.
 */
export const mockAuthAdapter: AuthAdapter = {
  kind: "mock",
  async restore() {
    return (await mock()).currentProfile();
  },
  async signIn({ email, password, rememberMe }) {
    const m = await mock();
    if (!DEMO_PASSWORD) console.warn("NEXT_PUBLIC_MOCK_PASSWORD is not set, so the demo accounts cannot sign in (see apps/web/.env.example).");
    // Feels like a network round trip, so loading states are visible.
    await new Promise((r) => setTimeout(r, 450));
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
    if (!me) throw new Error("The mock session could not be saved in this browser.");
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
    (await mock()).signOut();
  },
  onSessionEnded(listener) {
    // Signing out in another tab removes the stored session.
    const onStorage = (e: StorageEvent) => {
      if (e.key === "wn_session" && !e.newValue) listener();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  },
};
