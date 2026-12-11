"use client";

import dynamic from "next/dynamic";

/** Recharts is heavy and the dashboard sits far below the fold, so load it on demand. */
export const AnalyticsDashboardLazy = dynamic(() => import("./analytics-dashboard").then((m) => m.AnalyticsDashboard), {
  ssr: false,
  loading: () => <div aria-hidden className="glass-card h-[440px] animate-pulse rounded-3xl sm:h-[480px]" />,
});
