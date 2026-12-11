"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { authApi } from "../api/auth";
import { refreshSession, tokenStore } from "../api/client";
import type { AuthResponse, MeResponse, Membership, PublicUser } from "../api/types";
import { loginUrl, routes, safeNext } from "@/config/routes";
import { clearSessionHint, hasSessionHint, setSessionHint } from "./session-hint";

type Status = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  status: Status;
  user: PublicUser | null;
  memberships: Membership[];
  /** Store tokens from login / verify-email / OAuth and load the profile. */
  establish: (auth: AuthResponse) => Promise<MeResponse | null>;
  /** Reload user + memberships (e.g. after creating an organization). */
  reload: () => Promise<MeResponse | null>;
  logout: () => Promise<void>;
  /** Where to send the user after signing in. */
  routeAfterAuth: (me: MeResponse | null, next?: string | null) => string;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = React.useState<Status>("loading");
  const [me, setMe] = React.useState<MeResponse | null>(null);

  const loadMe = React.useCallback(async () => {
    try {
      const data = await authApi.me();
      setMe(data);
      setStatus("authenticated");
      return data;
    } catch {
      setMe(null);
      setStatus("unauthenticated");
      clearSessionHint();
      return null;
    }
  }, []);

  // Restore the session from the refresh cookie on first load. Visitors without the session hint
  // (most marketing traffic) are anonymous straight away, with no request to the API.
  React.useEffect(() => {
    if (!hasSessionHint()) {
      setStatus("unauthenticated");
      return;
    }
    let cancelled = false;
    refreshSession().then((auth) => {
      if (cancelled) return;
      if (auth) {
        setSessionHint(auth.session.rememberMe);
        void loadMe();
      } else {
        clearSessionHint();
        setStatus("unauthenticated");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadMe]);

  // A failed background refresh (expired / revoked session) signs the user out locally.
  React.useEffect(
    () =>
      tokenStore.subscribe((auth) => {
        if (!auth) {
          setMe(null);
          setStatus("unauthenticated");
          clearSessionHint();
        }
      }),
    [],
  );

  const establish = React.useCallback(
    async (auth: AuthResponse) => {
      tokenStore.set(auth.accessToken);
      setSessionHint(auth.session.rememberMe);
      return loadMe();
    },
    [loadMe],
  );

  const logout = React.useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // Server session may already be gone; clear locally regardless.
    }
    tokenStore.set(null);
    clearSessionHint();
    setMe(null);
    setStatus("unauthenticated");
  }, []);

  const routeAfterAuth = React.useCallback((data: MeResponse | null, next?: string | null) => {
    // New accounts set up their organization first; the wizard ends on the dashboard.
    if (data && data.memberships.length === 0) return routes.onboarding;
    return safeNext(next, routes.dashboard);
  }, []);

  const value = React.useMemo<AuthContextValue>(
    () => ({ status, user: me?.user ?? null, memberships: me?.memberships ?? [], establish, reload: loadMe, logout, routeAfterAuth }),
    [status, me, establish, loadMe, logout, routeAfterAuth],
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
