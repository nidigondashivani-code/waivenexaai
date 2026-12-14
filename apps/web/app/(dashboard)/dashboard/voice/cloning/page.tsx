import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { VoiceCloningPage } from "@/modules/voice-platform/cloning";

export const metadata: Metadata = { title: "Voice Cloning" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VoiceCloningPage />
    </Suspense>
  );
}
