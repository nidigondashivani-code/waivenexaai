"use client";

import { RouteError } from "@/components/lazy";

/** Catches render errors and failed lazy chunks in dashboard pages; the sidebar and top bar stay usable. */
export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError error={error} reset={reset} />;
}
