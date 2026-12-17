/**
 * Prefetching page code: every page is a lazily loaded route, so "prefetching" a link means starting
 * the download of the route modules it matches. Browsers cache module imports, so a second call is free.
 */
import { matchRoutes, type RouteObject } from "react-router";

let routeTree: RouteObject[] = [];
const started = new Set<string>();

/** Called once with the app's route tree (src/controllers/routes/index.tsx). */
export function registerRoutesForPrefetch(routes: RouteObject[]) {
  routeTree = routes;
}

export function prefetchRoute(href: string) {
  if (typeof window === "undefined" || routeTree.length === 0) return;
  let url: URL;
  try {
    url = new URL(href, window.location.href);
  } catch {
    return;
  }
  if (url.origin !== window.location.origin || started.has(url.pathname)) return;
  started.add(url.pathname);
  for (const match of matchRoutes(routeTree, url.pathname) ?? []) {
    const lazy = match.route.lazy;
    if (typeof lazy === "function") void (lazy as () => Promise<unknown>)().catch(() => started.delete(url.pathname));
  }
}
