/**
 * Error boundaries of the route tree. A page that throws, or whose code fails to download, shows the
 * shared RouteError inside its layout (the sidebar, auth card or site navigation stay usable).
 * A 404 (unknown feature slug or knowledge section) shows the not-found page.
 */
import * as React from "react";
import { isRouteErrorResponse, useLocation, useNavigate, useRouteError } from "react-router";
import { RouteError } from "@/shared/views/components/lazy";
import { RouteError as RootRouteError } from "@/shared/views/components/route-error";
import NotFound from "./not-found";

/** The thrown error as an Error, and a reset that re-renders the route (a new location resets the boundary). */
function useRouteErrorProps() {
  const raw = useRouteError();
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const error = React.useMemo(() => {
    if (raw instanceof Error) return raw;
    if (isRouteErrorResponse(raw)) return new Error(`${raw.status} ${raw.statusText}`);
    return new Error(String(raw));
  }, [raw]);
  const reset = React.useCallback(
    () => void navigate(pathname + search + hash, { replace: true, preventScrollReset: true }),
    [navigate, pathname, search, hash],
  );
  return { raw, error, reset };
}

/** Group boundaries pass 404s up to the root, which shows the not-found page outside every layout. */
function useGroupErrorProps() {
  const props = useRouteErrorProps();
  if (isRouteErrorResponse(props.raw) && props.raw.status === 404) throw props.raw;
  return props;
}

/** Top level: errors outside any layout, and 404s. */
export function RootBoundary() {
  const { raw, error, reset } = useRouteErrorProps();
  if (isRouteErrorResponse(raw) && raw.status === 404) return <NotFound />;
  return <RootRouteError error={error} reset={reset} />;
}

export function AuthError() {
  const { error, reset } = useGroupErrorProps();
  return <RouteError error={error} reset={reset} className="grid place-items-center py-6" />;
}

/** Catches render errors and failed lazy chunks in dashboard pages; the sidebar and top bar stay usable. */
export function DashboardError() {
  const { error, reset } = useGroupErrorProps();
  return <RouteError error={error} reset={reset} />;
}

export function MarketingError() {
  const { error, reset } = useGroupErrorProps();
  return <RouteError error={error} reset={reset} className="grid min-h-[70vh] place-items-center px-6 pt-24" />;
}
