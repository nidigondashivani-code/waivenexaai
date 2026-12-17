import * as React from "react";

/**
 * Renders `fallback` until the block scrolls near the viewport, then `children`. Pair it with a
 * `dynamic()` component (src/shared/controllers/router) so below-the-fold code is fetched only when a visitor gets close to it.
 * Without IntersectionObserver (old browsers, some bots) the content renders straight away.
 */
export function LazyInView({
  children,
  fallback,
  rootMargin = "400px 0px",
  className,
}: {
  children: React.ReactNode;
  fallback: React.ReactNode;
  rootMargin?: string;
  className?: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [rootMargin]);

  return (
    <div ref={ref} className={className}>
      {visible ? children : fallback}
    </div>
  );
}
