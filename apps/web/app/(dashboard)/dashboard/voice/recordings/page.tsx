import type { Metadata } from "next";
import { Suspense } from "react";
import { RecordingsPage } from "@/modules/voice-platform/recordings";

export const metadata: Metadata = { title: "Recordings" };

export default function Page() {
  return (
    <Suspense>
      <RecordingsPage />
    </Suspense>
  );
}
