import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { VoiceSettingsPage } from "@/modules/voice-platform/settings";

export const metadata: Metadata = { title: "Voice Settings" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VoiceSettingsPage />
    </Suspense>
  );
}
