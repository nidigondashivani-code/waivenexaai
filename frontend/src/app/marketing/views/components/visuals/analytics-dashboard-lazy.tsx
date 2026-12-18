import * as React from "react";
import { dynamic } from "@/shared/controllers/router";

/** Recharts is heavy; only start loading the dashboard once the section is near the viewport. */
const AnalyticsDashboard = dynamic(() => import("./analytics-dashboard").then((m) => m.AnalyticsDashboard), {
  ssr: false,
  loading: () => <div aria-hidden className="glass-card h-[440px] animate-pulse rounded-3xl sm:h-[480px]" />,
});

export function AnalyticsDashboardLazy() {
  const ref = React.useRef<HTMLDivElement>(null);
  const [nearViewport, setNearViewport] = React.useState(false);

  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (!("IntersectionObserver" in window)) {
      setNearViewport(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setNearViewport(true);
        observer.disconnect();
      },
      { rootMargin: "400px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="min-h-[440px] sm:min-h-[480px]" aria-busy={!nearViewport || undefined}>
      {nearViewport ? (
        <AnalyticsDashboard />
      ) : (
        <div aria-hidden className="glass-card h-[440px] animate-pulse rounded-3xl sm:h-[480px]" />
      )}
    </div>
  );
}
