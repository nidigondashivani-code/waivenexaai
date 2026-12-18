/**
 * A non-sensitive "probably signed in" flag on the frontend origin, read by the route guard (src/shared/controllers/router/guards.ts) to route
 * users before any JS runs. It grants nothing: the API authorises with the access token and the
 * httpOnly refresh cookie. If the hint is stale, the client refresh fails and clears it.
 */
export const SESSION_HINT_COOKIE = "wn_authed";

export function setSessionHint(persistent: boolean) {
  const maxAge = persistent ? `; Max-Age=${60 * 60 * 24 * 30}` : "";
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${SESSION_HINT_COOKIE}=1; Path=/; SameSite=Lax${maxAge}${secure}`;
}

export function clearSessionHint() {
  document.cookie = `${SESSION_HINT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

/** True when the hint is set. Lets public pages skip the session refresh for anonymous visitors. */
export function hasSessionHint() {
  return document.cookie.split("; ").includes(`${SESSION_HINT_COOKIE}=1`);
}
