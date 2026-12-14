import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { VoiceProfilesPage } from "@/modules/voice-platform/profiles";

export const metadata: Metadata = { title: "Voice Profiles" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VoiceProfilesPage />
    </Suspense>
  );
}
