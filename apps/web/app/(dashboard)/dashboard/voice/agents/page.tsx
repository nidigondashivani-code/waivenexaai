import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { VoiceAgentsPage } from "@/modules/voice-platform/agents";

export const metadata: Metadata = { title: "Voice Agents" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VoiceAgentsPage />
    </Suspense>
  );
}
