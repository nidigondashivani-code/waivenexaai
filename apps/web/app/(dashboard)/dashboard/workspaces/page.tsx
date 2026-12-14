import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/lazy";
import { WorkspacesPage } from "@/foundation/workspace";

export const metadata: Metadata = { title: "Workspaces" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <WorkspacesPage />
    </Suspense>
  );
}
