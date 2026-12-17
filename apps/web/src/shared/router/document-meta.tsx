import * as React from "react";
import { useMatches } from "react-router";
import { MANAGED_SELECTORS, metadataTags, resolveMetadata, type Metadata, type RouteMeta } from "./metadata";

export interface RouteHandle {
  meta?: RouteMeta;
}

/** Metadata of the matched routes, root first. */
export function useRouteMetadata(): Metadata[] {
  const matches = useMatches();
  return React.useMemo(
    () =>
      matches.map((m) => {
        const meta = (m.handle as RouteHandle | undefined)?.meta;
        return typeof meta === "function" ? (meta(m.params) ?? {}) : (meta ?? {});
      }),
    [matches],
  );
}

/**
 * Keeps `<title>` and the SEO tags in `<head>` in step with the current route. index.html ships the
 * site defaults (for crawlers and link previews that don't run JavaScript); this updates them in
 * place on every navigation, so no tag is ever duplicated.
 */
export function DocumentMeta() {
  const chain = useRouteMetadata();
  const resolved = React.useMemo(() => resolveMetadata(chain), [chain]);

  React.useEffect(() => {
    if (resolved.title) document.title = resolved.title;
    const wanted = new Map(metadataTags(resolved).map((t) => [t.selector, t]));
    for (const selector of MANAGED_SELECTORS) {
      const existing = document.head.querySelector(selector);
      const tag = wanted.get(selector);
      if (!tag) {
        existing?.remove();
        continue;
      }
      const el = existing ?? document.head.appendChild(document.createElement(tag.tag));
      for (const [k, v] of Object.entries(tag.attrs)) el.setAttribute(k, v);
    }
  }, [resolved]);

  return null;
}
