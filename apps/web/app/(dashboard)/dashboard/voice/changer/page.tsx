import type { Metadata } from "next";
import { Suspense } from "react";
import { VoiceChangerPage } from "@/modules/voice-platform/voice-changer";

export const metadata: Metadata = { title: "Voice Changer" };

export default function Page() {
  return (
    <Suspense>
      <VoiceChangerPage />
    </Suspense>
  );
}
