"use client";

import * as React from "react";

const subscribe = (onChange: () => void) => {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
};

/**
 * The page's query string, empty in the prerendered HTML and filled in on hydration. Unlike `useSearchParams`, the
 * page stays in the static HTML, so people see it before JavaScript loads. For pages that read links they were
 * opened with; it does not follow client-side navigation that only changes the query string.
 */
export function useUrlParams(): URLSearchParams {
  const search = React.useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => "",
  );
  return React.useMemo(() => new URLSearchParams(search), [search]);
}
