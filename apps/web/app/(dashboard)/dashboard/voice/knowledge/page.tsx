import type { Metadata } from "next";
import { Suspense } from "react";
import { VoiceKnowledgePage } from "@/modules/voice-platform/knowledge";

export const metadata: Metadata = { title: "Knowledge" };

export default function Page() {
  return (
    <Suspense>
      <VoiceKnowledgePage />
    </Suspense>
  );
}
