import type { Metadata } from "next";
import { Suspense } from "react";
import { ActivityPage } from "@/foundation/activity";

export const metadata: Metadata = { title: "Activity Logs" };

export default function Page() {
  return (
    <Suspense>
      <ActivityPage />
    </Suspense>
  );
}
