import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { CallEnginePage } from "@/modules/voice-platform/call-engine";

export const metadata: Metadata = { title: "Call Engine" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CallEnginePage />
    </Suspense>
  );
}
