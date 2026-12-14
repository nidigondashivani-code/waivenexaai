import type { Metadata } from "next";
import { Suspense } from "react";
import { VoiceProvidersPage } from "@/modules/voice-platform/providers/manager";

export const metadata: Metadata = { title: "Voice Providers" };

export default function Page() {
  return (
    <Suspense>
      <VoiceProvidersPage />
    </Suspense>
  );
}
