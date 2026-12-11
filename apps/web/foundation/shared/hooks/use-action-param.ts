"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * Quick actions and global search deep-link into pages with `?action=<name>` (e.g. `/dashboard/users?action=invite`).
 * A page calls `useActionParam("invite", () => setInviteOpen(true))`; the param is removed once handled.
 */
export function useActionParam(action: string, handler: () => void) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const handled = React.useRef(false);
  const requested = params.get("action") === action;
  React.useEffect(() => {
    if (!requested || handled.current) return;
    handled.current = true;
    handler();
    const next = new URLSearchParams(params.toString());
    next.delete("action");
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  }, [requested, handler, params, pathname, router]);
  React.useEffect(() => {
    if (!requested) handled.current = false;
  }, [requested]);
}

/** `?id=<uuid>` deep link (global search opens a record's detail drawer). */
export function useIdParam(): [string | null, (id: string | null) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const id = params.get("id");
  const set = React.useCallback(
    (next: string | null) => {
      const p = new URLSearchParams(params.toString());
      if (next) p.set("id", next);
      else p.delete("id");
      router.replace(p.size ? `${pathname}?${p}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );
  return [id, set];
}
