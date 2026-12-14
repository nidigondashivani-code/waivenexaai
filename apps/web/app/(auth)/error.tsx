"use client";

import { RouteError } from "@/components/lazy";

export default function AuthError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <RouteError error={error} reset={reset} className="grid place-items-center py-6" />;
}
