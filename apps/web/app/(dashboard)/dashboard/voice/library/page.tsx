import type { Metadata } from "next";
import { Suspense } from "react";
import { VoiceLibraryPage } from "@/modules/voice-platform/library";

export const metadata: Metadata = { title: "Voice Library" };

export default function Page() {
  return (
    <Suspense>
      <VoiceLibraryPage />
    </Suspense>
  );
}
