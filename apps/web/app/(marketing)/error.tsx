"use client";

import { RouteError } from "@/components/lazy";

export default function MarketingError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError error={error} reset={reset} className="grid min-h-[70vh] place-items-center px-6 pt-24" />;
}
