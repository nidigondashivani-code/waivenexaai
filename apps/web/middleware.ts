import { NextResponse, type NextRequest } from "next/server";
import { dashboardPathForFeature } from "@/config/modules";
import { isGuestOnlyPath, isProtectedPath, loginUrl, safeNext } from "@/config/routes";
import { SESSION_HINT_COOKIE } from "@/lib/auth/session-hint";

/**
 * Routing for the whole platform, decided before any page renders:
 *
 * - Protected (`/dashboard`, `/onboarding`) without a session → `/login?next=<requested path>`.
 * - Guest-only (`/login`, `/register`) with a session → the `next` destination, or `/dashboard`.
 * - A feature page (`/features/voice-ai`) with a session → its dashboard module (`/dashboard/voice`).
 *
 * The session check reads the `wn_authed` hint cookie. That is a routing decision, not the security
 * boundary: the API authorises every request with the access token, and the dashboard layout
 * re-checks the session on the client and signs out if the hint was stale.
 */
export function middleware(req: NextRequest) {
  const { pathname, search, searchParams } = req.nextUrl;
  const authed = req.cookies.get(SESSION_HINT_COOKIE)?.value === "1";
  const redirect = (to: string) => NextResponse.redirect(new URL(to, req.url));

  if (isProtectedPath(pathname)) {
    return authed ? NextResponse.next() : redirect(loginUrl(pathname + search));
  }

  if (isGuestOnlyPath(pathname)) {
    return authed ? redirect(safeNext(searchParams.get("next"))) : NextResponse.next();
  }

  if (authed) {
    const modulePath = dashboardPathForFeature(pathname);
    if (modulePath) return redirect(modulePath);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/onboarding/:path*", "/login", "/register", "/features/:path*"],
};
