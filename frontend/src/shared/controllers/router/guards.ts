/**
 * Routing rules for the whole platform, decided before any page renders (they were middleware.ts and
 * the redirects in next.config.ts):
 *
 * - Old URLs: `/account`, `/onboarding/organization|workspace`, and the dashboards of modules that are
 *   not built yet (`/dashboard/<module>/*` → `/features/<slug>`, derived from src/config/modules.ts).
 * - Protected (`/dashboard`, `/onboarding`) without a session → `/login?next=<requested path>`.
 * - Guest-only (`/login`, `/register`) with a session → the `next` destination, or `/dashboard`.
 * - A feature page (`/features/voice-ai`) with a session → its dashboard module (`/dashboard/voice`).
 *
 * The session check reads the `wn_authed` hint cookie. That is a routing decision, not the security
 * boundary: the API authorises every request with the access token, and the dashboard layout
 * re-checks the session and signs out if the hint was stale.
 *
 * - Subscription lock: while the active organization's subscription is not usable, every dashboard
 *   page except billing, the account page and the lock page itself → `/dashboard/subscription-required`.
 *   Also a routing decision only: the API answers 402 for premium calls.
 *
 * Pure functions (no React, no DOM): the router loader and the tests call them.
 */
import { dashboardPathForFeature, modules } from "@/config/modules";
import { isAllowedWhileLocked, isGuestOnlyPath, isProtectedPath, loginUrl, matchesPrefix, routes, safeNext } from "@/config/routes";
import { SESSION_HINT_COOKIE } from "@/services/auth/session-hint";

/** Exact-path redirects of routes from the separate auth portal, before the platform became one app. */
const LEGACY_REDIRECTS: Record<string, string> = {
  "/account": routes.account,
  "/onboarding/organization": routes.onboarding,
  "/onboarding/workspace": routes.onboarding,
};

/**
 * Modules that had a placeholder dashboard page (`/dashboard/<id>`): until they are built (no
 * `dashboardPath` yet), their old URLs open the feature page. Not permanent: the dashboards come back.
 */
export const unbuiltModuleRedirects = () =>
  modules.filter((m) => !m.dashboardPath).map((m) => ({ from: `${routes.dashboard}/${m.id}`, to: routes.feature(m.slug) }));

/** Where an old URL now lives (the query string is kept, as the config redirects did), or null. */
export function legacyRedirect(pathname: string, search = ""): string | null {
  const exact = LEGACY_REDIRECTS[pathname];
  if (exact) return exact + search;
  const unbuilt = unbuiltModuleRedirects().find((r) => matchesPrefix(pathname, r.from));
  return unbuilt ? unbuilt.to + search : null;
}

/** Whether the session hint cookie is set, from a `document.cookie` style string. */
export function hasSessionHintCookie(cookie: string): boolean {
  for (const part of cookie.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === SESSION_HINT_COOKIE) return part.slice(eq + 1).trim() === "1";
  }
  return false;
}

/** The session rules (what middleware.ts did) for one URL. */
function accessRedirect(pathname: string, search: string, authed: boolean): string | null {
  if (isProtectedPath(pathname.toLowerCase())) return authed ? null : loginUrl(pathname + search);
  if (isGuestOnlyPath(pathname.toLowerCase())) {
    if (!authed) return null;
    if (pathname.toLowerCase() === routes.platformLogin) return routes.platformDashboard;
    return safeNext(new URLSearchParams(search).get("next"));
  }
  return authed ? dashboardPathForFeature(pathname) : null;
}

/**
 * Where a request for `pathname` + `search` must go instead, or null to render it. Like the server
 * did: a trailing slash is dropped, old URLs are redirected first, then the session rules apply to
 * the resulting URL.
 */
export function routeRedirect(pathname: string, search: string, authed: boolean): string | null {
  let path = pathname;
  let query = search;
  let moved = false;
  if (path.length > 1 && path.endsWith("/")) {
    path = path.replace(/\/+$/, "") || "/";
    moved = true;
  }
  const legacy = legacyRedirect(path, query);
  if (legacy) {
    const url = new URL(legacy, "https://local.invalid");
    path = url.pathname;
    query = url.search;
    moved = true;
  }
  return accessRedirect(path, query, authed) ?? (moved ? path + query : null);
}

/**
 * The subscription lock for one URL: where a locked organization is sent instead of `pathname`, or
 * null to render it. `locked` is false whenever the state is unknown (not loaded, request failed, or
 * the member may not read billing), so a failed request never shuts the dashboard.
 */
export function subscriptionLockRedirect(pathname: string, locked: boolean): string | null {
  if (!locked || isAllowedWhileLocked(pathname)) return null;
  return routes.subscriptionRequired;
}
