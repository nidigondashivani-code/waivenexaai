"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import type { AuthResponse, MeResponse, Membership, PublicUser } from "../api/types";
import { isProtectedPath, loginUrl, routes } from "@/config/routes";
import { readActiveOrganizationId } from "./active-organization";
import { landingPath } from "./landing";
import { clearSessionHint, setSessionHint } from "./session-hint";
import { authAdapter, type SignInInput, type SignInResult } from "./adapters";
import type { AppRole } from "./roles";

type Status = "loading" | "authenticated" | "unauthenticated";

/** The signed-in person. `appRole` is set by providers that know it (dummy auth). */
export type SessionUser = PublicUser & { appRole?: AppRole | null };

interface AuthContextValue {
  status: Status;
  user: SessionUser | null;
  memberships: Membership[];
  /** Which provider signs people in ("mock" = dummy development accounts). */
  provider: typeof authAdapter.kind;
  /** Email + password sign-in. Throws ApiError on failure; may ask for a 2FA code. */
  signIn: (input: SignInInput) => Promise<SignInResult>;
  /** Adopt tokens from verify-email / invitations / 2FA / OAuth and load the profile. */
  establish: (auth: AuthResponse) => Promise<MeResponse | null>;
  /** Reload user + memberships (e.g. after creating an organization). */
  reload: () => Promise<MeResponse | null>;
  logout: () => Promise<void>;
  /** Where to send the user after signing in: `next` if their role can open it, else their role's home. */
  routeAfterAuth: (me: MeResponse | null, next?: string | null) => string;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

/**
 * Session state for the whole app. Who actually signs people in is the auth adapter
 * (lib/auth/adapters: dummy accounts, the JWT API, later Supabase); this provider only keeps React
 * state and the middleware's session-hint cookie in step with it.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = React.useState<Status>("loading");
  const [me, setMe] = React.useState<MeResponse | null>(null);
  const pathname = usePathname();
  const shouldRestoreSession = isProtectedPath(pathname);
  const restoreStarted = React.useRef(false);

  const queryClient = useQueryClient();
  const userId = React.useRef<string | null>(null);

  const apply = React.useCallback((data: MeResponse | null, rememberMe = true) => {
    // Cached API responses belong to the person who loaded them: drop them on sign-out or a change of user.
    const nextUserId = data?.user.id ?? null;
    if (userId.current && userId.current !== nextUserId) queryClient.clear();
    userId.current = nextUserId;
    setMe(data);
    setStatus(data ? "authenticated" : "unauthenticated");
    if (data) setSessionHint(rememberMe);
    else clearSessionHint();
    return data;
  }, [queryClient]);

  // Restore the session on first load.
  React.useEffect(() => {
    // Middleware gates these routes by the session hint. Restore only when a protected client tree
    // needs the profile; public pages and auth forms don't need a mock-storage read or API refresh.
    if (!shouldRestoreSession || status !== "loading" || restoreStarted.current) return;
    restoreStarted.current = true;
    authAdapter
      .restore()
      .catch(() => null)
      .then((data) => apply(data));
  }, [apply, shouldRestoreSession, status]);

  // The provider ended the session (expired, revoked, signed out elsewhere): sign out locally.
  React.useEffect(() => authAdapter.onSessionEnded(() => apply(null)), [apply]);

  const signIn = React.useCallback(
    async (input: SignInInput) => {
      const result = await authAdapter.signIn(input);
      if (result.status === "signed-in") apply(result.me, input.rememberMe);
      return result;
    },
    [apply],
  );

  const establish = React.useCallback(async (auth: AuthResponse) => apply(await authAdapter.establish(auth), auth.session.rememberMe), [apply]);

  const reload = React.useCallback(async () => apply(await authAdapter.loadProfile().catch(() => null)), [apply]);

  const logout = React.useCallback(async () => {
    await authAdapter.signOut();
    apply(null);
  }, [apply]);

  const routeAfterAuth = React.useCallback((data: MeResponse | null, next?: string | null) => {
    return data ? landingPath(data, next, readActiveOrganizationId()) : routes.dashboard;
  }, []);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      status,
      user: (me?.user as SessionUser | undefined) ?? null,
      memberships: me?.memberships ?? [],
      provider: authAdapter.kind,
      signIn,
      establish,
      reload,
      logout,
      routeAfterAuth,
    }),
    [status, me, signIn, establish, reload, logout, routeAfterAuth],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>");
  return ctx;
}

/** Client guard for protected pages: redirects to /login (keeping the destination) once we know there's no session. */
export function useRequireAuth() {
  const auth = useAuth();
  const router = useRouter();
  React.useEffect(() => {
    if (auth.status === "unauthenticated") {
      router.replace(loginUrl(location.pathname + location.search));
    }
  }, [auth.status, router]);
  return auth;
}
