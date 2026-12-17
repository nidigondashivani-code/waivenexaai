"use client";

import * as React from "react";
import { breakpoints, mediaUp, type Breakpoint } from "../tokens/breakpoints";

/** Subscribe to a CSS media query. Returns `false` during SSR. */
export function useMediaQuery(query: string): boolean {
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** `true` when the viewport is at least the given breakpoint wide. */
export function useBreakpoint(bp: Breakpoint): boolean {
  return useMediaQuery(mediaUp(bp));
}

/** `true` below the `md` breakpoint (768px). */
export function useIsMobile(): boolean {
  return !useMediaQuery(`(min-width: ${breakpoints.md}px)`);
}
