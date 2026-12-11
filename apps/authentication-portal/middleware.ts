import { NextResponse, type NextRequest } from "next/server";

const SESSION_HINT_COOKIE = "wn_authed";
const PROTECTED = ["/onboarding", "/account"];
const GUEST_ONLY = ["/login", "/register"];

/**
 * Route-level redirects based on the session hint cookie (UX only, not a security boundary:
 * the API enforces auth on every request and pages re-check with useRequireAuth()).
 */
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const authed = req.cookies.get(SESSION_HINT_COOKIE)?.value === "1";

  if (!authed && PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  if (authed && GUEST_ONLY.includes(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/account";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/onboarding/:path*", "/account/:path*", "/login", "/register"],
};
