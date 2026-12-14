import type { Metadata } from "next";
import { Suspense } from "react";
import { VoiceAgentsPage } from "@/modules/voice-platform/agents";

export const metadata: Metadata = { title: "Voice Agents" };

export default function Page() {
  return (
    <Suspense>
      <VoiceAgentsPage />
    </Suspense>
  );
}
