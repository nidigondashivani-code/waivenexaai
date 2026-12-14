import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { ActivityPage } from "@/foundation/activity";

export const metadata: Metadata = { title: "Activity Logs" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ActivityPage />
    </Suspense>
  );
}
