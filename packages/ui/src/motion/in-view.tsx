"use client";

import * as React from "react";

/**
 * Holds back the entrance animation of elements that start below the fold until they scroll into view.
 * Elements already on screen when the page hydrates are left alone, so nothing visible is ever hidden again.
 */
export function InViewGate(props: React.HTMLAttributes<HTMLDivElement>) {
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    el.dataset.inView = "pending";
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        el.dataset.inView = "shown";
        io.disconnect();
      },
      { rootMargin: "-60px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      delete el.dataset.inView;
    };
  }, []);

  return <div ref={ref} data-in-view="static" {...props} />;
}
