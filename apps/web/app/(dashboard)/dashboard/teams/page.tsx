import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { TeamsPage } from "@/foundation/teams";

export const metadata: Metadata = { title: "Teams" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TeamsPage />
    </Suspense>
  );
}
