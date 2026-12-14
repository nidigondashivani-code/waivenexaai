"use client";

import * as React from "react";

/**
 * For overlays loaded on demand: false until the overlay is first opened, true from then on, so its
 * code is only downloaded when someone needs it and it stays mounted to play its close animation.
 */
export function useMountOnOpen(open: boolean): boolean {
  const [mounted, setMounted] = React.useState(open);
  React.useEffect(() => {
    if (open) setMounted(true);
  }, [open]);
  return mounted || open;
}

/** Renders `children` only once `open` has been true; see {@link useMountOnOpen}. */
export function MountOnOpen({ open, children }: { open: boolean; children: React.ReactNode }) {
  return useMountOnOpen(open) ? <>{children}</> : null;
}
