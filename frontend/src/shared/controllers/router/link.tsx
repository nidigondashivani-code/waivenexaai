import * as React from "react";
import { Link as RouterLink } from "react-router";
import { prefetchRoute } from "./prefetch";

export interface LinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  href: string;
  /** Replace the current history entry instead of adding one. */
  replace?: boolean;
  /** `false` keeps the scroll position after navigating. Default: scroll to the top (or to the `#hash`). */
  scroll?: boolean;
  /**
   * `false` turns prefetching off. Otherwise the page's code is downloaded when the pointer rests on the
   * link or it receives focus (intent), not when the link scrolls into view.
   */
  prefetch?: boolean | null;
  ref?: React.Ref<HTMLAnchorElement>;
}

/** Client-side link (the app's replacement for `next/link`). External and `mailto:` hrefs render a plain anchor. */
export function Link({ href, replace, scroll, prefetch, onPointerEnter, onFocus, ref, ...rest }: LinkProps) {
  const intent = prefetch !== false;
  return (
    <RouterLink
      ref={ref}
      to={href}
      replace={replace}
      preventScrollReset={scroll === false}
      onPointerEnter={(e) => {
        onPointerEnter?.(e);
        if (intent) prefetchRoute(href);
      }}
      onFocus={(e) => {
        onFocus?.(e);
        if (intent) prefetchRoute(href);
      }}
      {...rest}
    />
  );
}

export default Link;
