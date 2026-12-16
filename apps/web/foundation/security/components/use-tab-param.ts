"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * Active tab kept in `?tab=` so tabs are linkable and survive reloads. `aliases` maps older or
 * informal tab names (in stored notifications, bookmarks) to a real tab.
 */
export function useTabParam<T extends string>(tabs: readonly T[], fallback: T, aliases: Record<string, T> = {}): [T, (tab: string) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const given = params.get("tab");
  const raw = (given && aliases[given]) || given;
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
