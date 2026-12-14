import type { Metadata } from "next";
import { Suspense } from "react";
import { VoiceDashboardPage } from "@/modules/voice-platform/dashboard";

export const metadata: Metadata = { title: "Voice Platform" };

export default function Page() {
  return (
    <Suspense>
      <VoiceDashboardPage />
    </Suspense>
  );
}
