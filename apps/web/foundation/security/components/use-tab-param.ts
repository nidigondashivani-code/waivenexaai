"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Active tab kept in `?tab=` so tabs are linkable and survive reloads. */
export function useTabParam<T extends string>(tabs: readonly T[], fallback: T): [T, (tab: string) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const raw = params.get("tab");
  const tab = (tabs as readonly string[]).includes(raw ?? "") ? (raw as T) : fallback;
  const set = React.useCallback(
    (next: string) => {
      const p = new URLSearchParams(params.toString());
      if (next === fallback) p.delete("tab");
      else p.set("tab", next);
      router.replace(p.size ? `${pathname}?${p}` : pathname, { scroll: false });
    },
    [params, router, pathname, fallback],
  );
  return [tab, set];
}
