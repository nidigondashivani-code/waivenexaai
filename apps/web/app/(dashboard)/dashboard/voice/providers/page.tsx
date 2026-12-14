import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { VoiceProvidersPage } from "@/modules/voice-platform/providers/manager";

export const metadata: Metadata = { title: "Voice Providers" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VoiceProvidersPage />
    </Suspense>
  );
}
