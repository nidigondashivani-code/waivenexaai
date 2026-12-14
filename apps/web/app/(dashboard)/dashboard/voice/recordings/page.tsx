import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { RecordingsPage } from "@/modules/voice-platform/recordings";

export const metadata: Metadata = { title: "Recordings" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RecordingsPage />
    </Suspense>
  );
}
