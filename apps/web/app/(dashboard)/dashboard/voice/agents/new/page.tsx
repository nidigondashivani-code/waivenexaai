import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { AgentBuilderPage } from "@/modules/voice-platform/agents";

export const metadata: Metadata = { title: "New voice agent" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AgentBuilderPage />
    </Suspense>
  );
}
