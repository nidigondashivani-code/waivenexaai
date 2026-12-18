import * as React from "react";

const subscribe = (onChange: () => void) => {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
};

/**
 * The page's query string, read from window.location. For pages that read links they were opened with; it
 * does not follow client-side navigation that only changes the query string (use `useSearchParams` for that).
 */
export function useUrlParams(): URLSearchParams {
  const search = React.useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => "",
  );
  return React.useMemo(() => new URLSearchParams(search), [search]);
}
