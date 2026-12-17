/**
 * The navigation hooks pages and components use, with the same names and shapes as the ones they
 * replaced (`next/navigation`), implemented on React Router.
 */
import * as React from "react";
import { useLocation, useNavigate, useParams as useRouterParams, useRevalidator, useSearchParams as useRouterSearchParams } from "react-router";
import { prefetchRoute } from "./prefetch";

export interface NavigateOptions {
  /** `false` keeps the scroll position (React Router: `preventScrollReset`). Default: scroll to the top. */
  scroll?: boolean;
}

export interface AppRouter {
  push(href: string, options?: NavigateOptions): void;
  replace(href: string, options?: NavigateOptions): void;
  back(): void;
  forward(): void;
  /** Re-runs route loaders. There are no server components, so this does not refetch page data (use React Query). */
  refresh(): void;
  /** Downloads the code of the page at `href` ahead of a navigation. */
  prefetch(href: string): void;
}

/** Imperative navigation. The returned object is stable between renders. */
export function useRouter(): AppRouter {
  const navigate = useNavigate();
  const { revalidate } = useRevalidator();
  // useNavigate's function is stable in a data router; the ref keeps this object stable regardless.
  const latest = React.useRef({ navigate, revalidate });
  latest.current = { navigate, revalidate };
  return React.useMemo<AppRouter>(
    () => ({
      push: (href, options) => void latest.current.navigate(href, { preventScrollReset: options?.scroll === false }),
      replace: (href, options) => void latest.current.navigate(href, { replace: true, preventScrollReset: options?.scroll === false }),
      back: () => void latest.current.navigate(-1),
      forward: () => void latest.current.navigate(1),
      refresh: () => void latest.current.revalidate(),
      prefetch: (href) => prefetchRoute(href),
    }),
    [],
  );
}

/** The current path, without the query string or hash. */
export function usePathname(): string {
  return useLocation().pathname;
}

/** The current query string. Read-only: change it by navigating (`router.replace`). A new object when the query changes. */
export function useSearchParams(): URLSearchParams {
  return useRouterSearchParams()[0];
}

/** The dynamic segments of the current route, e.g. `{ agentId }` on `/dashboard/voice/agents/:agentId`. */
export function useParams<T extends Record<string, string | undefined> = Record<string, string | undefined>>(): T {
  return useRouterParams() as T;
}
