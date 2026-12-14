import type { Metadata } from "next";
import { Suspense } from "react";
import { VoiceAnalyticsPage } from "@/modules/voice-platform/analytics";

export const metadata: Metadata = { title: "Voice Analytics" };

export default function Page() {
  return (
    <Suspense>
      <VoiceAnalyticsPage />
    </Suspense>
  );
}
