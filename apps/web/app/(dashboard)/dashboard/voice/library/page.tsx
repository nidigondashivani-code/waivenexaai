import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { VoiceLibraryPage } from "@/modules/voice-platform/library";

export const metadata: Metadata = { title: "Voice Library" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VoiceLibraryPage />
    </Suspense>
  );
}
