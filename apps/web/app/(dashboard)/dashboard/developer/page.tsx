import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { DeveloperPage } from "@/foundation/developer";

export const metadata: Metadata = { title: "Developer" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DeveloperPage />
    </Suspense>
  );
}
