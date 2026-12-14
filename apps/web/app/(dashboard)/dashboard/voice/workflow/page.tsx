import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { VoiceWorkflowPage } from "@/modules/voice-platform/workflow";

export const metadata: Metadata = { title: "Workflow" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VoiceWorkflowPage />
    </Suspense>
  );
}
