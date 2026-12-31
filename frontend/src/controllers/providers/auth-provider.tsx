import { ErrorState } from "@/shared/views/components/states";
import { reportFailure } from "@/services/api/recovery";
import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { useRouter } from "@/shared/controllers/router";
import type { AuthResponse, MeResponse, Membership, PublicUser } from "@/services/api/types";
import { loginUrl, routes, safeNext } from "@/config/routes";
import { clearSessionHint, hasSessionHint, setSessionHint } from "@/services/auth/session-hint";
import { readActiveOrganizationId } from "@/services/auth/active-organization";
import { landingPath } from "@/services/auth/landing";
import { authAdapter, type SignInInput, type SignInResult } from "@/services/auth/adapters";
import type { AppRole } from "@/services/auth/roles";

// Start the existing authenticated restore while the dashboard route modules load.
let initialSession: Promise<MeResponse | null> | undefined;
export function preloadDashboardSession() {
  if (hasSessionHint() && authAdapter.kind === "api") {
    initialSession ??= authAdapter.restore();
    void initialSession.catch(() => undefined);
  }
}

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
  /** Where to send the user after signing in. */
  routeAfterAuth: (me: MeResponse | null, next?: string | null) => string;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

/**
 * Session state for the whole app. Who actually signs people in is the auth adapter
 * (src/services/auth/adapters: dummy accounts, the JWT API, later Supabase); this provider only keeps React
 * state and the route guard's session-hint cookie in step with it.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const client = useQueryClient();
  const owner = React.useRef<string | undefined>(undefined);
  const [status, setStatus] = React.useState<Status>("loading");
  const [me, setMe] = React.useState<MeResponse | null>(null);

  /** `rememberMe` is known when a session starts; on restore the existing hint cookie is kept as it is. */
  const apply = React.useCallback((data: MeResponse | null, rememberMe?: boolean) => {
    if (!data || owner.current !== data.user.id) {
      // Public pricing can still be loading when session restoration finishes.
      client.removeQueries({ predicate: ({ queryKey }) =>
        queryKey.length !== 1 || (queryKey[0] !== "display-pricing" && queryKey[0] !== "display-rates" && queryKey[0] !== "public-plans")
      });
      client.getMutationCache().clear();
    }
    owner.current = data?.user.id;
    setMe(data);
    setStatus(data ? "authenticated" : "unauthenticated");
    if (!data) clearSessionHint();
    else if (rememberMe !== undefined) setSessionHint(rememberMe);
    else if (!hasSessionHint()) setSessionHint(false);
    return data;
  }, [client]);

  const [restoreError, setRestoreError] = React.useState<unknown>();
  const [attempt, retry] = React.useReducer(n => n + 1, 0);
  React.useEffect(() => {
    if (!restoreError) return;
    const reconnect = () => retry();
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [restoreError]);
  // Restore the session on first load.
  React.useEffect(() => {
    let cancelled = false;
    setRestoreError(undefined);
    const restore = initialSession ?? authAdapter.restore();
    void restore.then(data => {
      if (!cancelled) {
        initialSession = undefined;
        apply(data);
      }
    }, error => {
      if (cancelled) return;
      initialSession = undefined;
      reportFailure(error, "session");
      if (/^\/(dashboard|admin|platform)(\/|$)/.test(location.pathname)) setRestoreError(error);
      else setStatus("unauthenticated");
    });
    return () => {
      cancelled = true;
    };
  }, [apply, attempt]);

  // The provider ended the session (expired, revoked, signed out elsewhere): sign out locally.
  React.useEffect(() => authAdapter.onSessionEnded(() => apply(null)), [apply]);
  React.useEffect(() => authAdapter.onProfileChanged?.((data) => apply(data)), [apply]);

  const signIn = React.useCallback(
    async (input: SignInInput) => {
      const result = await authAdapter.signIn(input);
      if (result.status === "signed-in") apply(result.me, input.rememberMe);
      return result;
    },
    [apply],
  );

  const establish = React.useCallback(async (auth: AuthResponse) => apply(await authAdapter.establish(auth), auth.session.rememberMe), [apply]);

  const reload = React.useCallback(async () => {
    try { return apply(await authAdapter.loadProfile()); }
    catch (error) { reportFailure(error, "session"); return me; }
  }, [apply, me]);

  const logout = React.useCallback(async () => {
    await authAdapter.signOut();
    apply(null);
  }, [apply]);

  const routeAfterAuth = React.useCallback((data: MeResponse | null, next?: string | null) => {
    // Each role has its own starting page: employees open their department's workspace.
    return data ? landingPath(data, next, readActiveOrganizationId()) : safeNext(next, routes.dashboard);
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

  if (restoreError && status === "loading" && /^\/(dashboard|admin|platform)(\/|$)/.test(location.pathname)) return <ErrorState error={restoreError} onRetry={retry} />;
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
