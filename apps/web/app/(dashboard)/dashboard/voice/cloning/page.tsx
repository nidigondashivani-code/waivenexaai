import type { Metadata } from "next";
import { Suspense } from "react";
import { VoiceCloningPage } from "@/modules/voice-platform/cloning";

export const metadata: Metadata = { title: "Voice Cloning" };

export default function Page() {
  return (
    <Suspense>
      <VoiceCloningPage />
    </Suspense>
  );
}
