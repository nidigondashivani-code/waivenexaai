import type { Metadata } from "next";
import { Suspense } from "react";
import { VoiceProfilesPage } from "@/modules/voice-platform/profiles";

export const metadata: Metadata = { title: "Voice Profiles" };

export default function Page() {
  return (
    <Suspense>
      <VoiceProfilesPage />
    </Suspense>
  );
}
